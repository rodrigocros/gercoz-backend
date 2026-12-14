import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DeviationStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { buildDeviationCode } from './deviations.code';
import { CloseDeviationDto } from './dto/close-deviation.dto';
import { CreateDeviationDto } from './dto/create-deviation.dto';
import { DeviationTransitionDto } from './dto/deviation-transition.dto';
import { ListDeviationsQuery } from './dto/list-deviations.dto';
import { VerifyDeviationDto } from './dto/verify-deviation.dto';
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

  async transition(
    id: string,
    dto: DeviationTransitionDto,
    userId: string,
    restaurantId: string,
  ): Promise<DeviationDetail> {
    await this.prisma.$transaction(async (tx) => {
      const deviation = await tx.deviation.findFirst({
        where: { id, restaurantId },
      });
      if (!deviation) throw new NotFoundException('Desvio não encontrado');

      if (deviation.version !== dto.version) {
        throw new ConflictException('Desvio alterado por outro usuário');
      }

      const plan = this.transitionPlan(dto, deviation.status);

      await tx.deviation.update({
        where: { id },
        data: {
          ...plan.data,
          status: plan.toStatus,
          version: { increment: 1 },
        },
      });

      await tx.deviationEvent.create({
        data: {
          deviationId: id,
          fromStatus: deviation.status,
          toStatus: plan.toStatus,
          userId,
          ...(plan.notes ? { notes: plan.notes } : {}),
        },
      });
    });

    return this.findOne(id, restaurantId);
  }

  async verify(
    id: string,
    dto: VerifyDeviationDto,
    userId: string,
    restaurantId: string,
  ): Promise<DeviationDetail> {
    await this.prisma.$transaction(async (tx) => {
      const deviation = await tx.deviation.findFirst({
        where: { id, restaurantId },
      });
      if (!deviation) throw new NotFoundException('Desvio não encontrado');

      if (deviation.version !== dto.version) {
        throw new ConflictException('Desvio alterado por outro usuário');
      }

      if (deviation.status !== DeviationStatus.IN_VERIFICATION) {
        throw new ConflictException(
          'Só é possível verificar um desvio em verificação',
        );
      }

      const verificationMethod = this.requiredText(
        dto.verificationMethod,
        'Informe o método de verificação',
      );
      const verificationResult = this.requiredText(
        dto.verificationResult,
        'Informe o resultado da verificação',
      );
      const evidence = this.requiredText(dto.evidence, 'Informe a evidência');
      const notes = this.trimOrNull(dto.notes);

      const nextStatus = dto.verificationPassed
        ? DeviationStatus.IN_VERIFICATION
        : DeviationStatus.IN_TREATMENT;

      await tx.deviation.update({
        where: { id },
        data: {
          verificationMethod,
          verificationResult,
          evidence,
          verificationPassed: dto.verificationPassed,
          verifiedBy: userId,
          verifiedAt: new Date(),
          status: nextStatus,
          version: { increment: 1 },
        },
      });

      if (!dto.verificationPassed) {
        await tx.deviationEvent.create({
          data: {
            deviationId: id,
            fromStatus: DeviationStatus.IN_VERIFICATION,
            toStatus: DeviationStatus.IN_TREATMENT,
            userId,
            ...(notes ? { notes } : {}),
          },
        });
      }
    });

    return this.findOne(id, restaurantId);
  }

  async close(
    id: string,
    dto: CloseDeviationDto,
    userId: string,
    restaurantId: string,
  ): Promise<DeviationDetail> {
    await this.prisma.$transaction(async (tx) => {
      const deviation = await tx.deviation.findFirst({
        where: { id, restaurantId },
      });
      if (!deviation) throw new NotFoundException('Desvio não encontrado');

      if (deviation.version !== dto.version) {
        throw new ConflictException('Desvio alterado por outro usuário');
      }

      if (deviation.status !== DeviationStatus.IN_VERIFICATION) {
        throw new ConflictException(
          'Só é possível encerrar um desvio em verificação',
        );
      }

      if (deviation.verificationPassed !== true) {
        throw new ConflictException('Encerramento exige verificação aprovada');
      }

      if (
        deviation.reopenedAt &&
        (!deviation.verifiedAt || deviation.verifiedAt <= deviation.reopenedAt)
      ) {
        throw new ConflictException(
          'Encerramento exige verificação após a reabertura',
        );
      }

      const disposition =
        dto.disposition !== undefined
          ? this.trimOrNull(dto.disposition)
          : undefined;
      const notes = this.trimOrNull(dto.notes);

      await tx.deviation.update({
        where: { id },
        data: {
          status: DeviationStatus.CLOSED,
          closedAt: new Date(),
          ...(disposition !== undefined ? { disposition } : {}),
          version: { increment: 1 },
        },
      });

      await tx.deviationEvent.create({
        data: {
          deviationId: id,
          fromStatus: DeviationStatus.IN_VERIFICATION,
          toStatus: DeviationStatus.CLOSED,
          userId,
          ...(notes ? { notes } : {}),
        },
      });
    });

    return this.findOne(id, restaurantId);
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

  private transitionPlan(
    dto: DeviationTransitionDto,
    status: DeviationStatus,
  ): {
    toStatus: DeviationStatus;
    data: Prisma.DeviationUpdateInput;
    notes: string | null;
  } {
    switch (dto.action) {
      case 'contain':
        if (status !== DeviationStatus.OPEN) {
          throw new ConflictException('Só é possível conter um desvio aberto');
        }
        return {
          toStatus: DeviationStatus.CONTAINED,
          data: {
            containment: this.requiredText(dto.containment, 'Informe a contenção'),
          },
          notes: this.trimOrNull(dto.notes),
        };

      case 'treat':
        if (
          status !== DeviationStatus.CONTAINED &&
          status !== DeviationStatus.IN_TREATMENT
        ) {
          throw new ConflictException(
            'Só é possível tratar um desvio contido ou em tratamento',
          );
        }
        return {
          toStatus: DeviationStatus.IN_TREATMENT,
          data: {
            cause: this.requiredText(dto.cause, 'Informe a causa'),
            correctiveAction: this.requiredText(
              dto.correctiveAction,
              'Informe a ação corretiva',
            ),
            ...(dto.disposition !== undefined
              ? { disposition: this.trimOrNull(dto.disposition) }
              : {}),
          },
          notes: this.trimOrNull(dto.notes),
        };

      case 'verify':
        if (status !== DeviationStatus.IN_TREATMENT) {
          throw new ConflictException(
            'Só é possível enviar para verificação um desvio em tratamento',
          );
        }
        return {
          toStatus: DeviationStatus.IN_VERIFICATION,
          data: {},
          notes: this.trimOrNull(dto.notes),
        };

      case 'reopen':
        if (status !== DeviationStatus.CLOSED) {
          throw new ConflictException(
            'Só é possível reabrir um desvio encerrado',
          );
        }
        return {
          toStatus: DeviationStatus.IN_TREATMENT,
          data: {
            reopenedAt: new Date(),
            newDueAt: new Date(this.requiredNewDueAt(dto.newDueAt)),
          },
          notes: this.requiredText(
            dto.notes,
            'Informe a justificativa da reabertura',
          ),
        };
    }
  }

  private requiredNewDueAt(value?: string): string {
    const trimmed = value?.trim();
    if (!trimmed) throw new BadRequestException('Informe um novo prazo');
    const date = new Date(trimmed);
    if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
      throw new BadRequestException('Informe um novo prazo futuro');
    }
    return trimmed;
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
