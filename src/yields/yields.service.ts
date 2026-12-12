import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FactorStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { CreateYieldFactorDto } from './dto/create-yield-factor.dto';
import { UpdateYieldFactorDto } from './dto/update-yield-factor.dto';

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
    if (!ingredient) throw new NotFoundException('Ingredient não encontrado');
  }

  private toDate(value?: string): Date | null | undefined {
    if (value === undefined) return undefined;
    return value ? new Date(value) : null;
  }
}
