import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ProductionStatus, RevisionStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { CreateProductionOrderDto } from './dto/create-production-order.dto';
import { consumptionCost, summarizeLot } from './production.calculation';
import {
  ProductionConsumptionDetail,
  ProductionControlDetail,
  ProductionOrderDetail,
} from './production.types';

const ORDER_INCLUDE = {
  sheetRevision: {
    include: { sheet: { select: { id: true, code: true, name: true } } },
  },
  consumptions: {
    include: {
      ingredient: { select: { id: true, name: true, unit: true } },
    },
  },
  controls: { orderBy: { measuredAt: 'asc' as const } },
};

type OrderWithRelations = Prisma.ProductionOrderGetPayload<{
  include: typeof ORDER_INCLUDE;
}>;

type ConsumptionWithIngredient = Prisma.ProductionConsumptionGetPayload<{
  include: { ingredient: { select: { id: true; name: true; unit: true } } };
}>;

@Injectable()
export class ProductionService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    dto: CreateProductionOrderDto,
    userId: string,
    restaurantId: string,
  ): Promise<ProductionOrderDetail> {
    const existing = await this.prisma.productionOrder.findFirst({
      where: { restaurantId, code: dto.code },
      include: ORDER_INCLUDE,
    });
    if (existing) return this.toDetail(existing);

    const revision = await this.prisma.technicalSheetRevision.findFirst({
      where: { id: dto.sheetRevisionId, sheet: { restaurantId } },
      include: { sheet: { select: { id: true, code: true, name: true } } },
    });
    if (!revision) throw new NotFoundException('Revisão não encontrada');
    if (
      revision.status !== RevisionStatus.APPROVED ||
      revision.supersededAt !== null
    ) {
      throw new ConflictException('Revisão não está aprovada e vigente');
    }

    try {
      const order = await this.prisma.productionOrder.create({
        data: {
          restaurantId,
          createdBy: userId,
          code: dto.code,
          sheetRevisionId: dto.sheetRevisionId,
          status: ProductionStatus.PLANNED,
          plannedWeight: dto.plannedWeight ?? revision.yieldWeight,
          plannedPortions: dto.plannedPortions ?? revision.plannedPortions,
          packagingCost: dto.packagingCost ?? null,
          otherCosts: dto.otherCosts ?? null,
          equipment: dto.equipment ?? null,
          program: dto.program ?? null,
          gn: dto.gn ?? null,
          batches: dto.batches ?? null,
          shift: dto.shift ?? null,
          team: dto.team ?? null,
          startAt: dto.startAt ? new Date(dto.startAt) : null,
          notes: dto.notes ?? null,
        },
        include: ORDER_INCLUDE,
      });
      return this.toDetail(order);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const raced = await this.prisma.productionOrder.findFirst({
          where: { restaurantId, code: dto.code },
          include: ORDER_INCLUDE,
        });
        if (raced) return this.toDetail(raced);
      }
      throw error;
    }
  }

  async findAll(
    query: { status?: ProductionStatus; from?: Date; to?: Date },
    restaurantId: string,
  ): Promise<ProductionOrderDetail[]> {
    const orders = await this.prisma.productionOrder.findMany({
      where: {
        restaurantId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.from || query.to
          ? { createdAt: { gte: query.from, lte: query.to } }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: ORDER_INCLUDE,
    });
    return orders.map((order) => this.toDetail(order));
  }

  async findOne(id: string, restaurantId: string) {
    const order = await this.prisma.productionOrder.findFirst({
      where: { id, restaurantId },
      include: ORDER_INCLUDE,
    });
    if (!order) throw new NotFoundException('Lote não encontrado');
    return this.toDetail(order);
  }

  private toDetail(order: OrderWithRelations): ProductionOrderDetail {
    const consumptions = order.consumptions.map((consumption) =>
      this.toConsumption(consumption),
    );

    const summary = summarizeLot({
      plannedWeight: this.numberOrNull(order.plannedWeight),
      plannedPortions: order.plannedPortions,
      actualWeight: this.numberOrNull(order.actualWeight),
      actualPortions: order.actualPortions,
      rejectedPortions: order.rejectedPortions,
      leftoverWeight: this.numberOrNull(order.leftoverWeight),
      leftoverPolicy: order.sheetRevision.leftoverPolicy,
      packagingCost: this.numberOrNull(order.packagingCost) ?? 0,
      otherCosts: this.numberOrNull(order.otherCosts) ?? 0,
      consumptions: consumptions.map((consumption) => ({
        ingredientId: consumption.ingredientId,
        ingredientName: consumption.ingredientName,
        quantity: consumption.quantity,
        unit: consumption.unit,
        ingredientUnit: consumption.ingredientUnit,
        unitPrice: consumption.unitPrice,
      })),
    });

    return {
      id: order.id,
      restaurantId: order.restaurantId,
      code: order.code,
      status: order.status,
      sheetRevisionId: order.sheetRevisionId,
      plannedWeight: this.numberOrNull(order.plannedWeight),
      plannedPortions: order.plannedPortions,
      actualWeight: this.numberOrNull(order.actualWeight),
      actualPortions: order.actualPortions,
      rejectedPortions: order.rejectedPortions,
      leftoverWeight: this.numberOrNull(order.leftoverWeight),
      leftoverDestination: order.leftoverDestination,
      packagingCost: this.numberOrNull(order.packagingCost),
      otherCosts: this.numberOrNull(order.otherCosts),
      equipment: order.equipment,
      program: order.program,
      gn: order.gn,
      batches: order.batches,
      shift: order.shift,
      team: order.team,
      startAt: order.startAt,
      endAt: order.endAt,
      notes: order.notes,
      version: order.version,
      createdBy: order.createdBy,
      closedBy: order.closedBy,
      closedAt: order.closedAt,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      sheet: order.sheetRevision.sheet,
      revision: {
        id: order.sheetRevision.id,
        revisionNumber: order.sheetRevision.revisionNumber,
        status: order.sheetRevision.status,
        yieldWeight: this.numberOrNull(order.sheetRevision.yieldWeight),
        yieldUnit: order.sheetRevision.yieldUnit,
        standardPortion: this.numberOrNull(order.sheetRevision.standardPortion),
        portionUnit: order.sheetRevision.portionUnit,
        plannedPortions: order.sheetRevision.plannedPortions,
        leftoverPolicy: order.sheetRevision.leftoverPolicy,
        approvedAt: order.sheetRevision.approvedAt,
      },
      consumptions,
      controls: order.controls.map((control) => this.toControl(control)),
      summary,
    };
  }

  private toConsumption(
    consumption: ConsumptionWithIngredient,
  ): ProductionConsumptionDetail {
    const { quantityInIngredientUnit, lineCost } = consumptionCost({
      ingredientId: consumption.ingredientId,
      ingredientName: consumption.ingredient.name,
      quantity: Number(consumption.quantity),
      unit: consumption.unit,
      ingredientUnit: consumption.ingredient.unit,
      unitPrice: this.numberOrNull(consumption.unitPrice),
    });

    return {
      id: consumption.id,
      ingredientId: consumption.ingredientId,
      ingredientName: consumption.ingredient.name,
      ingredientUnit: consumption.ingredient.unit,
      sourceLot: consumption.sourceLot,
      quantity: Number(consumption.quantity),
      unit: consumption.unit,
      quantityInIngredientUnit,
      unitPrice: this.numberOrNull(consumption.unitPrice),
      priceValidFrom: consumption.priceValidFrom,
      priceMissing: consumption.priceMissing,
      lineCost,
      notes: consumption.notes,
    };
  }

  private toControl(
    control: OrderWithRelations['controls'][number],
  ): ProductionControlDetail {
    return {
      id: control.id,
      orderId: control.orderId,
      stepId: control.stepId,
      type: control.type,
      measuredAt: control.measuredAt,
      value: Number(control.value),
      unit: control.unit,
      limitMin: this.numberOrNull(control.limitMin),
      limitMax: this.numberOrNull(control.limitMax),
      popRef: control.popRef,
      operator: control.operator,
      action: control.action,
      notes: control.notes,
    };
  }

  private numberOrNull(value: Prisma.Decimal | null): number | null {
    return value === null ? null : Number(value);
  }
}
