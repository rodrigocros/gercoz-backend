import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DeviationStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { buildDeviationCode } from './deviations.code';
import { CreateDeviationDto } from './dto/create-deviation.dto';
import { ListDeviationsQuery } from './dto/list-deviations.dto';
import {
  DeviationDetail,
  DeviationEventDetail,
  DeviationSummary,
} from './deviations.types';

export const DEVIATION_INCLUDE = {
  order: { select: { id: true, code: true, status: true } },
  events: {
    include: { user: { select: { name: true } } },
    orderBy: { at: 'asc' as const },
  },
} satisfies Prisma.DeviationInclude;

export type DeviationWithRelations = Prisma.DeviationGetPayload<{
  include: typeof DEVIATION_INCLUDE;
}>;

type DeviationSummaryRow = Prisma.DeviationGetPayload<{
  include: { order: { select: { id: true; code: true } } };
}>;

@Injectable()
export class DeviationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    query: ListDeviationsQuery,
    restaurantId: string,
  ): Promise<DeviationSummary[]> {
    const deviations = await this.prisma.deviation.findMany({
      where: {
        restaurantId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.severity ? { severity: query.severity } : {}),
        ...(query.orderId ? { orderId: query.orderId } : {}),
      },
      orderBy: { openedAt: 'desc' },
      include: { order: { select: { id: true, code: true } } },
    });
    return deviations.map((deviation) => this.toSummary(deviation));
  }

  async create(
    dto: CreateDeviationDto,
    userId: string,
    restaurantId: string,
  ): Promise<DeviationDetail> {
    const requirement = this.requiredText(dto.requirement, 'Informe o requisito');
    const description = this.requiredText(dto.description, 'Informe a descrição');
    const responsible = this.requiredText(
      dto.responsible,
      'Informe o responsável',
    );

    const originStep = this.trimOrNull(dto.originStep);
    const impactedUnit = this.trimOrNull(dto.impactedUnit);

    if (
      dto.impactedQuantity !== undefined &&
      dto.impactedQuantity !== null &&
      impactedUnit === null
    ) {
      throw new BadRequestException('Informe a unidade da quantidade impactada');
    }

    let orderId: string | null = null;
    if (dto.orderId) {
      const order = await this.prisma.productionOrder.findFirst({
        where: { id: dto.orderId, restaurantId },
        select: { id: true },
      });
      if (!order) throw new NotFoundException('Lote não encontrado');
      orderId = order.id;
    }

    const id = await this.createWithRetry({
      dto,
      userId,
      restaurantId,
      requirement,
      description,
      responsible,
      originStep,
      impactedUnit,
      orderId,
    });

    return this.findOne(id, restaurantId);
  }

  async findOne(id: string, restaurantId: string): Promise<DeviationDetail> {
    const deviation = await this.prisma.deviation.findFirst({
      where: { id, restaurantId },
      include: DEVIATION_INCLUDE,
    });
    if (!deviation) throw new NotFoundException('Desvio não encontrado');
    return this.toDetail(deviation);
  }

  private async createWithRetry(input: {
    dto: CreateDeviationDto;
    userId: string;
    restaurantId: string;
    requirement: string;
    description: string;
    responsible: string;
    originStep: string | null;
    impactedUnit: string | null;
    orderId: string | null;
  }): Promise<string> {
    const {
      dto,
      userId,
      restaurantId,
      requirement,
      description,
      responsible,
      originStep,
      impactedUnit,
      orderId,
    } = input;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = await this.nextCode(restaurantId);
      try {
        const created = await this.prisma.$transaction(async (tx) => {
          const deviation = await tx.deviation.create({
            data: {
              restaurantId,
              orderId,
              code,
              openedAt: new Date(),
              originStep,
              requirement,
              severity: dto.severity,
              impactedQuantity: dto.impactedQuantity ?? null,
              impactedUnit,
              description,
              responsible,
              dueAt: new Date(dto.dueAt),
              status: DeviationStatus.OPEN,
              createdBy: userId,
            },
          });
          await tx.deviationEvent.create({
            data: {
              deviationId: deviation.id,
              fromStatus: null,
              toStatus: DeviationStatus.OPEN,
              userId,
            },
          });
          return deviation;
        });
        return created.id;
      } catch (error) {
        if (this.isP2002(error)) continue;
        throw error;
      }
    }

    throw new ConflictException('Não foi possível gerar o código do desvio');
  }

  private async nextCode(restaurantId: string): Promise<string> {
    const year = new Date().getUTCFullYear();
    const codes = await this.prisma.deviation.findMany({
      where: { restaurantId, code: { startsWith: `DV-${year}-` } },
      select: { code: true },
    });
    return buildDeviationCode(
      year,
      codes.map((row) => row.code),
    );
  }

  private isP2002(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: unknown }).code === 'P2002'
    );
  }

  private toSummary(deviation: DeviationSummaryRow): DeviationSummary {
    return {
      id: deviation.id,
      code: deviation.code,
      status: deviation.status,
      severity: deviation.severity,
      requirement: deviation.requirement,
      responsible: deviation.responsible,
      dueAt: deviation.dueAt,
      newDueAt: deviation.newDueAt,
      openedAt: deviation.openedAt,
      order: deviation.order,
    };
  }

  private toDetail(deviation: DeviationWithRelations): DeviationDetail {
    return {
      id: deviation.id,
      code: deviation.code,
      status: deviation.status,
      severity: deviation.severity,
      requirement: deviation.requirement,
      responsible: deviation.responsible,
      dueAt: deviation.dueAt,
      newDueAt: deviation.newDueAt,
      openedAt: deviation.openedAt,
      orderId: deviation.orderId,
      order: deviation.order,
      originStep: deviation.originStep,
      impactedQuantity:
        deviation.impactedQuantity === null
          ? null
          : Number(deviation.impactedQuantity),
      impactedUnit: deviation.impactedUnit,
      description: deviation.description,
      containment: deviation.containment,
      cause: deviation.cause,
      correctiveAction: deviation.correctiveAction,
      disposition: deviation.disposition,
      verificationMethod: deviation.verificationMethod,
      verificationResult: deviation.verificationResult,
      verificationPassed: deviation.verificationPassed,
      evidence: deviation.evidence,
      verifiedBy: deviation.verifiedBy,
      verifiedAt: deviation.verifiedAt,
      closedAt: deviation.closedAt,
      reopenedAt: deviation.reopenedAt,
      version: deviation.version,
      createdBy: deviation.createdBy,
      createdAt: deviation.createdAt,
      updatedAt: deviation.updatedAt,
      events: deviation.events.map((event) => this.toEvent(event)),
    };
  }

  private toEvent(
    event: DeviationWithRelations['events'][number],
  ): DeviationEventDetail {
    return {
      id: event.id,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      userId: event.userId,
      userName: event.user.name,
      at: event.at,
      notes: event.notes,
    };
  }

  private requiredText(
    value: string | null | undefined,
    message: string,
  ): string {
    const trimmed = value?.trim() ?? '';
    if (trimmed.length === 0) throw new BadRequestException(message);
    return trimmed;
  }

  private trimOrNull(value?: string | null): string | null {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  }
}
