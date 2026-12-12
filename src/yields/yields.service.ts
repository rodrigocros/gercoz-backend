import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FactorStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { CalculationError } from '../technical-sheets/calculation/units';
import { AggregateTrialsDto } from './dto/aggregate-trials.dto';
import { CreateFactorFromTrialsDto } from './dto/create-factor-from-trials.dto';
import { CreateYieldFactorDto } from './dto/create-yield-factor.dto';
import { CreateYieldTrialDto } from './dto/create-yield-trial.dto';
import { UpdateYieldFactorDto } from './dto/update-yield-factor.dto';
import {
  AggregatedTrials,
  aggregateTrials as aggregateTrialMeasurements,
  computeTrialFactors,
  factorValueForKind,
  TrialFactors,
  TrialMeasurements,
} from './yields.calculation';

const MIN_SAMPLE_SIZE = 3;

@Injectable()
export class YieldsService {
  constructor(private prisma: PrismaService) {}

  async findFactors(
    query: { ingredientId?: string; status?: FactorStatus },
    restaurantId: string,
  ) {
    return this.prisma.yieldFactor.findMany({
      where: {
        restaurantId,
        ...(query.ingredientId ? { ingredientId: query.ingredientId } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createFactor(
    dto: CreateYieldFactorDto,
    userId: string,
    restaurantId: string,
  ) {
    if (dto.ingredientId) {
      await this.assertIngredient(dto.ingredientId, restaurantId);
    }

    return this.prisma.yieldFactor.create({
      data: {
        restaurantId,
        createdBy: userId,
        status: FactorStatus.REFERENCE,
        kind: dto.kind,
        value: dto.value,
        ingredientId: dto.ingredientId ?? null,
        cut: dto.cut ?? null,
        method: dto.method ?? null,
        equipment: dto.equipment ?? null,
        weighingPoint: dto.weighingPoint ?? null,
        source: dto.source ?? null,
        sourceRef: dto.sourceRef ?? null,
        sampleSize: dto.sampleSize ?? null,
        validFrom: this.toDate(dto.validFrom) ?? null,
        validTo: this.toDate(dto.validTo) ?? null,
        notes: dto.notes ?? null,
      },
    });
  }

  async updateFactor(
    id: string,
    dto: UpdateYieldFactorDto,
    restaurantId: string,
  ) {
    const existing = await this.findFactorOrFail(id, restaurantId);

    if (existing.status === FactorStatus.APPROVED) {
      throw new ConflictException('Fator aprovado não pode ser editado');
    }
    if (existing.status === FactorStatus.INACTIVE) {
      throw new ConflictException('Fator inativo não pode ser editado');
    }
    if (dto.ingredientId) {
      await this.assertIngredient(dto.ingredientId, restaurantId);
    }

    const { validFrom, validTo, ...rest } = dto;
    const data: Prisma.YieldFactorUncheckedUpdateInput = { ...rest };
    if (validFrom !== undefined) data.validFrom = this.toDate(validFrom);
    if (validTo !== undefined) data.validTo = this.toDate(validTo);

    return this.prisma.yieldFactor.update({ where: { id }, data });
  }

  async approveFactor(id: string, userId: string, restaurantId: string) {
    const existing = await this.findFactorOrFail(id, restaurantId);

    if (existing.status === FactorStatus.INACTIVE) {
      throw new ConflictException('Fator inativo não pode ser homologado');
    }
    if (existing.sampleSize != null && existing.sampleSize < MIN_SAMPLE_SIZE) {
      throw new BadRequestException(
        'Ensaio AF-R07 exige ao menos 3 lotes comparáveis',
      );
    }

    return this.prisma.yieldFactor.update({
      where: { id },
      data: {
        status: FactorStatus.APPROVED,
        approvedBy: userId,
        approvedAt: new Date(),
      },
    });
  }

  async deactivateFactor(id: string, restaurantId: string) {
    await this.findFactorOrFail(id, restaurantId);

    return this.prisma.yieldFactor.update({
      where: { id },
      data: { status: FactorStatus.INACTIVE },
    });
  }

  async createTrial(dto: CreateYieldTrialDto, restaurantId: string) {
    if (dto.sheetRevisionId) {
      const revision = await this.prisma.technicalSheetRevision.findFirst({
        where: { id: dto.sheetRevisionId, sheet: { restaurantId } },
      });
      if (!revision) throw new NotFoundException('Revisão não encontrada');
    }
    if (dto.ingredientId) {
      await this.assertIngredient(dto.ingredientId, restaurantId);
    }
    if (dto.factorId) {
      await this.findFactorOrFail(dto.factorId, restaurantId);
    }

    const factors = this.computeTrialFactorsOrFail({
      pb: dto.pb,
      pl: dto.pl,
      pc: dto.pc,
    });

    return this.prisma.yieldTrial.create({
      data: {
        restaurantId,
        sheetRevisionId: dto.sheetRevisionId ?? null,
        ingredientId: dto.ingredientId ?? null,
        factorId: dto.factorId ?? null,
        lotCode: dto.lotCode ?? null,
        performedAt: new Date(dto.performedAt),
        operator: dto.operator ?? null,
        method: dto.method ?? null,
        equipment: dto.equipment ?? null,
        weighingPoint: dto.weighingPoint ?? null,
        pb: dto.pb,
        pl: dto.pl,
        pc: dto.pc,
        trimmings: dto.trimmings ?? null,
        broth: dto.broth ?? null,
        fc: factors.fc,
        fco: factors.fco,
        globalYield: factors.globalYield,
        notes: dto.notes ?? null,
      },
    });
  }

  async findTrials(
    query: { sheetRevisionId?: string; ingredientId?: string },
    restaurantId: string,
  ) {
    return this.prisma.yieldTrial.findMany({
      where: {
        restaurantId,
        ...(query.sheetRevisionId
          ? { sheetRevisionId: query.sheetRevisionId }
          : {}),
        ...(query.ingredientId ? { ingredientId: query.ingredientId } : {}),
      },
      orderBy: { performedAt: 'desc' },
    });
  }

  async findTrial(id: string, restaurantId: string) {
    const trial = await this.prisma.yieldTrial.findFirst({
      where: { id, restaurantId },
    });
    if (!trial) throw new NotFoundException('Ensaio não encontrado');
    return trial;
  }

  async aggregateTrials(
    dto: AggregateTrialsDto,
    restaurantId: string,
  ): Promise<AggregatedTrials> {
    await this.assertIngredient(dto.ingredientId, restaurantId);

    const trials = await this.prisma.yieldTrial.findMany({
      where: this.buildTrialAggregateWhere(dto, restaurantId),
      orderBy: { performedAt: 'asc' },
    });

    // Sem ensaios a agregação é vazia, não um erro: quem decide recusar é o
    // consumidor (ex.: criar fator medido).
    return aggregateTrialMeasurements(
      trials.map((trial) => ({
        pb: Number(trial.pb),
        pl: Number(trial.pl),
        pc: Number(trial.pc),
      })),
    );
  }

  async createFactorFromTrials(
    dto: CreateFactorFromTrialsDto,
    userId: string,
    restaurantId: string,
  ) {
    const aggregate = await this.aggregateTrials(dto, restaurantId);

    if (aggregate.count === 0) {
      throw new BadRequestException(
        'Nenhum ensaio encontrado para os critérios',
      );
    }

    return this.prisma.yieldFactor.create({
      data: {
        restaurantId,
        createdBy: userId,
        status: FactorStatus.MEASURED,
        kind: dto.kind,
        ingredientId: dto.ingredientId,
        value: this.factorValueOrFail(dto.kind, aggregate),
        sampleSize: aggregate.count,
        cut: dto.cut ?? null,
        method: dto.method ?? null,
        equipment: dto.equipment ?? null,
        weighingPoint: dto.weighingPoint ?? null,
        source: dto.source ?? 'AF-R07',
        sourceRef: dto.sourceRef ?? null,
        validFrom: this.toDate(dto.validFrom) ?? null,
        validTo: this.toDate(dto.validTo) ?? null,
        notes: dto.notes ?? null,
      },
    });
  }

  private buildTrialAggregateWhere(
    dto: AggregateTrialsDto,
    restaurantId: string,
  ): Prisma.YieldTrialWhereInput {
    const performedAt: Prisma.DateTimeFilter = {};
    if (dto.performedFrom) performedAt.gte = this.toDate(dto.performedFrom);
    if (dto.performedTo) performedAt.lte = this.toDate(dto.performedTo);

    return {
      restaurantId,
      ingredientId: dto.ingredientId,
      ...(dto.method ? { method: dto.method } : {}),
      ...(dto.equipment ? { equipment: dto.equipment } : {}),
      ...(dto.weighingPoint ? { weighingPoint: dto.weighingPoint } : {}),
      ...(dto.performedFrom || dto.performedTo ? { performedAt } : {}),
    };
  }

  private factorValueOrFail(
    kind: CreateFactorFromTrialsDto['kind'],
    aggregate: AggregatedTrials,
  ): number {
    try {
      return factorValueForKind(kind, aggregate);
    } catch (error) {
      // Agregação sem valor é entrada inválida, não falha do servidor.
      if (error instanceof CalculationError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  private async findFactorOrFail(id: string, restaurantId: string) {
    const factor = await this.prisma.yieldFactor.findFirst({
      where: { id, restaurantId },
    });
    if (!factor) throw new NotFoundException('Fator não encontrado');
    return factor;
  }

  private async assertIngredient(ingredientId: string, restaurantId: string) {
    const ingredient = await this.prisma.ingredient.findFirst({
      where: { id: ingredientId, restaurantId },
    });
    if (!ingredient) throw new NotFoundException('Insumo não encontrado');
  }

  private computeTrialFactorsOrFail(
    measurements: TrialMeasurements,
  ): TrialFactors {
    try {
      return computeTrialFactors(measurements);
    } catch (error) {
      // Massa inválida é entrada inválida, não falha do servidor.
      if (error instanceof CalculationError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  private toDate(value?: string): Date | null | undefined {
    if (value === undefined) return undefined;
    return value ? new Date(value) : null;
  }
}
