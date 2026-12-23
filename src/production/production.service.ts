import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  ProductionStatus,
  RevisionStatus,
  StockMovementType,
  Unit,
} from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import {
  convertQuantity,
  CalculationError,
} from '../technical-sheets/calculation/units';
import { TechnicalSheetsService } from '../technical-sheets/technical-sheets.service';
import { StockService } from '../stock/stock.service';
import type { SheetTotals } from '../technical-sheets/technical-sheets.types';
import { CloseProductionOrderDto } from './dto/close-production-order.dto';
import { CorrectProductionOrderDto } from './dto/correct-production-order.dto';
import { CreateConsumptionDto } from './dto/create-consumption.dto';
import { CreateControlDto } from './dto/create-control.dto';
import { CreateProductionOrderDto } from './dto/create-production-order.dto';
import { UpdateConsumptionDto } from './dto/update-consumption.dto';
import { UpdateProductionOrderDto } from './dto/update-production-order.dto';
import { buildOrderCsv } from './production.csv';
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
  deviations: {
    select: {
      id: true,
      code: true,
      status: true,
      severity: true,
      requirement: true,
      openedAt: true,
    },
    orderBy: { openedAt: 'desc' as const },
  },
};

type OrderWithRelations = Prisma.ProductionOrderGetPayload<{
  include: typeof ORDER_INCLUDE;
}>;

type ConsumptionWithIngredient = Prisma.ProductionConsumptionGetPayload<{
  include: { ingredient: { select: { id: true; name: true; unit: true } } };
}>;

const LEFTOVER_EPSILON = 1e-9;
const META_EPSILON = 1e-6;

function snapNearZero(value: number): number {
  return Math.abs(value) < LEFTOVER_EPSILON ? 0 : value;
}

type RevisionPortionFields = {
  yieldUnit: Unit;
  standardPortion: Prisma.Decimal | number | null;
  portionUnit: Unit;
};

@Injectable()
export class ProductionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly technicalSheets: TechnicalSheetsService,
    private readonly stock: StockService,
  ) {}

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

    if (dto.plannedPortions !== undefined && dto.plannedWeight !== undefined) {
      throw new BadRequestException('Informe porções ou peso, mas não ambos');
    }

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

    const target =
      dto.plannedPortions !== undefined
        ? { plannedPortions: dto.plannedPortions }
        : dto.plannedWeight !== undefined
          ? { plannedWeight: dto.plannedWeight }
          : undefined;
    const totals = await this.technicalSheets.calculateRevisionTotals(
      dto.sheetRevisionId,
      restaurantId,
      target,
    );
    const scale = totals.scale;
    const packagingCost =
      dto.packagingCost ??
      (revision.packagingCost === null
        ? 0
        : Number(revision.packagingCost) * scale);
    const otherCosts =
      dto.otherCosts ??
      (revision.otherCosts === null ? 0 : Number(revision.otherCosts) * scale);

    try {
      const order = await this.prisma.productionOrder.create({
        data: {
          restaurantId,
          createdBy: userId,
          code: dto.code,
          sheetRevisionId: dto.sheetRevisionId,
          status: ProductionStatus.PLANNED,
          plannedWeight: totals.targetUseful,
          plannedPortions: totals.plannedPortions,
          packagingCost,
          otherCosts,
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
    includeDeviations = true,
  ): Promise<ProductionOrderDetail[]> {
    const orders = await this.prisma.productionOrder.findMany({
      where: {
        restaurantId,
        archivedAt: null,
        ...(query.status ? { status: query.status } : {}),
        ...(query.from || query.to
          ? { createdAt: { gte: query.from, lte: query.to } }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: ORDER_INCLUDE,
    });
    return orders.map((order) => this.toDetail(order, includeDeviations));
  }

  async findOne(id: string, restaurantId: string, includeDeviations = true) {
    const order = await this.prisma.productionOrder.findFirst({
      where: { id, restaurantId },
      include: ORDER_INCLUDE,
    });
    if (!order) throw new NotFoundException('Lote não encontrado');
    return this.toDetail(order, includeDeviations);
  }

  async exportCsv(
    id: string,
    restaurantId: string,
    includeDeviations = true,
  ): Promise<string> {
    return buildOrderCsv(
      await this.findOne(id, restaurantId, includeDeviations),
    );
  }

  async update(
    id: string,
    dto: UpdateProductionOrderDto,
    restaurantId: string,
  ): Promise<ProductionOrderDetail> {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.productionOrder.findFirst({
        where: { id, restaurantId },
        include: { sheetRevision: true },
      });
      if (!order) throw new NotFoundException('Lote não encontrado');
      if (order.status !== ProductionStatus.PLANNED) {
        throw new ConflictException(
          'Lote alterado por outro usuário ou fora do status planejado',
        );
      }
      if (order.version !== dto.version) {
        throw new ConflictException(
          'Lote alterado por outro usuário ou fora do status planejado',
        );
      }

      const hasMeta =
        dto.plannedWeight !== undefined || dto.plannedPortions !== undefined;
      let plannedWeight: number | null = null;
      let plannedPortions: number | null = null;
      let scaleRatio: number | null = null;

      if (hasMeta) {
        let totals: SheetTotals;

        if (
          dto.plannedWeight !== undefined &&
          dto.plannedPortions !== undefined
        ) {
          const revision = order.sheetRevision;
          if (
            revision.standardPortion === null ||
            !(Number(revision.standardPortion) > 0)
          ) {
            throw new BadRequestException(
              'Porção padrão da revisão é obrigatória para informar peso e porções juntos',
            );
          }
          totals = await this.technicalSheets.calculateRevisionTotals(
            order.sheetRevisionId,
            restaurantId,
            { plannedWeight: dto.plannedWeight },
          );
          let portionedWeight: number;
          try {
            portionedWeight = convertQuantity(
              dto.plannedPortions * Number(revision.standardPortion),
              revision.portionUnit,
              revision.yieldUnit,
            );
          } catch (error) {
            if (error instanceof CalculationError) {
              throw new BadRequestException(error.message);
            }
            throw error;
          }
          if (Math.abs(dto.plannedWeight - portionedWeight) > META_EPSILON) {
            throw new BadRequestException(
              'Peso e porções planejados não são consistentes com a porção padrão',
            );
          }
          plannedWeight = totals.targetUseful;
          plannedPortions = dto.plannedPortions;
        } else if (dto.plannedWeight !== undefined) {
          totals = await this.technicalSheets.calculateRevisionTotals(
            order.sheetRevisionId,
            restaurantId,
            { plannedWeight: dto.plannedWeight },
          );
          plannedWeight = totals.targetUseful;
          plannedPortions = totals.plannedPortions;
        } else {
          totals = await this.technicalSheets.calculateRevisionTotals(
            order.sheetRevisionId,
            restaurantId,
            { plannedPortions: dto.plannedPortions },
          );
          plannedWeight = totals.targetUseful;
          plannedPortions = dto.plannedPortions!;
        }

        const baseYield = totals.yieldWeight;
        const currentWeight = this.numberOrNull(order.plannedWeight);
        const oldScale =
          currentWeight !== null && baseYield !== null && baseYield > 0
            ? currentWeight / baseYield
            : 1;
        scaleRatio = oldScale > 0 ? totals.scale / oldScale : totals.scale;
      }

      const data: Prisma.ProductionOrderUpdateManyMutationInput = {
        ...(hasMeta ? { plannedWeight, plannedPortions } : {}),
        ...(dto.packagingCost !== undefined
          ? { packagingCost: dto.packagingCost }
          : hasMeta && scaleRatio !== null && order.packagingCost !== null
            ? { packagingCost: Number(order.packagingCost) * scaleRatio }
            : {}),
        ...(dto.otherCosts !== undefined
          ? { otherCosts: dto.otherCosts }
          : hasMeta && scaleRatio !== null && order.otherCosts !== null
            ? { otherCosts: Number(order.otherCosts) * scaleRatio }
            : {}),
        ...(dto.equipment !== undefined ? { equipment: dto.equipment } : {}),
        ...(dto.program !== undefined ? { program: dto.program } : {}),
        ...(dto.gn !== undefined ? { gn: dto.gn } : {}),
        ...(dto.batches !== undefined ? { batches: dto.batches } : {}),
        ...(dto.shift !== undefined ? { shift: dto.shift } : {}),
        ...(dto.team !== undefined ? { team: dto.team } : {}),
        ...(dto.startAt !== undefined
          ? { startAt: new Date(dto.startAt) }
          : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        version: { increment: 1 },
      };

      const result = await tx.productionOrder.updateMany({
        where: {
          id,
          restaurantId,
          status: ProductionStatus.PLANNED,
          version: dto.version,
        },
        data,
      });

      if (result.count === 0) {
        throw new ConflictException(
          'Lote alterado por outro usuário ou fora do status planejado',
        );
      }

      return this.reloadDetail(tx, id, restaurantId);
    });
  }

  async start(
    id: string,
    restaurantId: string,
  ): Promise<ProductionOrderDetail> {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.productionOrder.findFirst({
        where: { id, restaurantId },
        select: { id: true, startAt: true },
      });
      if (!order) throw new NotFoundException('Lote não encontrado');

      const result = await tx.productionOrder.updateMany({
        where: { id, restaurantId, status: ProductionStatus.PLANNED },
        data: {
          status: ProductionStatus.IN_PROGRESS,
          startAt: order.startAt ?? new Date(),
          version: { increment: 1 },
        },
      });
      if (result.count === 0) {
        throw new ConflictException('Só é possível iniciar um lote planejado');
      }

      return this.reloadDetail(tx, id, restaurantId);
    });
  }

  async cancel(
    id: string,
    userId: string,
    restaurantId: string,
  ): Promise<ProductionOrderDetail> {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.productionOrder.findFirst({
        where: { id, restaurantId },
        select: {
          id: true,
          status: true,
          sheetRevisionId: true,
          consumptions: {
            include: {
              ingredient: { select: { id: true, name: true, unit: true } },
            },
          },
        },
      });
      if (!order) throw new NotFoundException('Lote não encontrado');

      const result = await tx.productionOrder.updateMany({
        where: {
          id,
          restaurantId,
          status: {
            in: [ProductionStatus.PLANNED, ProductionStatus.IN_PROGRESS],
          },
        },
        data: {
          status: ProductionStatus.CANCELLED,
          version: { increment: 1 },
        },
      });

      if (result.count === 0) {
        throw new ConflictException(
          'Só é possível cancelar lote planejado ou em andamento',
        );
      }

      if (order.status === ProductionStatus.IN_PROGRESS) {
        for (const consumption of order.consumptions ?? []) {
          const quantity = convertQuantity(
            Number(consumption.quantity),
            consumption.unit,
            consumption.ingredient.unit,
          );
          await this.stock.credit(tx, {
            restaurantId,
            ingredientId: consumption.ingredientId,
            quantity,
            type: StockMovementType.CONSUMPTION_REVERSAL,
            unitCost:
              consumption.unitPrice === null
                ? null
                : Number(consumption.unitPrice),
            productionOrderId: order.id,
            productionConsumptionId: consumption.id,
            sheetRevisionId: order.sheetRevisionId,
            createdBy: userId,
            notes: 'Estorno do cancelamento do lote',
          });
        }
      }

      return this.reloadDetail(tx, id, restaurantId);
    });
  }

  async addConsumption(
    id: string,
    dto: CreateConsumptionDto,
    userId: string,
    restaurantId: string,
  ): Promise<ProductionConsumptionDetail> {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.productionOrder.findFirst({
        where: { id, restaurantId },
        select: { id: true, status: true, sheetRevisionId: true },
      });
      if (!order) throw new NotFoundException('Lote não encontrado');
      if (order.status !== ProductionStatus.IN_PROGRESS) {
        throw new ConflictException(
          'Consumo só pode ser registrado em lote em andamento',
        );
      }

      const ingredient = await tx.ingredient.findFirst({
        where: { id: dto.ingredientId, restaurantId },
        include: {
          priceHistory: { orderBy: { changedAt: 'desc' as const }, take: 1 },
        },
      });
      if (!ingredient) throw new NotFoundException('Insumo não encontrado');

      let quantityInIngredientUnit: number;
      try {
        quantityInIngredientUnit = convertQuantity(
          dto.quantity,
          dto.unit,
          ingredient.unit,
        );
      } catch (error) {
        if (error instanceof CalculationError) {
          throw new BadRequestException(error.message);
        }
        throw error;
      }

      const unitPrice =
        ingredient.costPrice === null ? null : Number(ingredient.costPrice);

      const created = await tx.productionConsumption.create({
        data: {
          orderId: id,
          ingredientId: ingredient.id,
          quantity: dto.quantity,
          unit: dto.unit,
          sourceLot: dto.sourceLot ?? null,
          notes: dto.notes ?? null,
          unitPrice,
          priceValidFrom:
            ingredient.priceHistory[0]?.changedAt ?? ingredient.createdAt,
          priceMissing: unitPrice === null,
        },
        include: {
          ingredient: { select: { id: true, name: true, unit: true } },
        },
      });

      await this.stock.debit(tx, {
        restaurantId,
        ingredientId: ingredient.id,
        quantity: quantityInIngredientUnit,
        type: StockMovementType.CONSUMPTION,
        unitCost: unitPrice,
        productionOrderId: id,
        productionConsumptionId: created.id,
        sheetRevisionId: order.sheetRevisionId,
        createdBy: userId,
      });

      return this.toConsumption(created);
    });
  }

  async updateConsumption(
    id: string,
    consumptionId: string,
    dto: UpdateConsumptionDto,
    userId: string,
    restaurantId: string,
  ): Promise<ProductionConsumptionDetail> {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.productionOrder.findFirst({
        where: { id, restaurantId },
        select: { id: true, status: true, sheetRevisionId: true },
      });
      if (!order) throw new NotFoundException('Lote não encontrado');
      if (order.status !== ProductionStatus.IN_PROGRESS) {
        throw new ConflictException(
          'Consumo só pode ser alterado em lote em andamento',
        );
      }

      const consumption = await tx.productionConsumption.findFirst({
        where: { id: consumptionId, orderId: id },
        include: {
          ingredient: { select: { id: true, name: true, unit: true } },
        },
      });
      if (!consumption) throw new NotFoundException('Consumo não encontrado');

      const oldQuantityInIngredientUnit = convertQuantity(
        Number(consumption.quantity),
        consumption.unit,
        consumption.ingredient.unit,
      );
      const quantity = dto.quantity ?? Number(consumption.quantity);
      const unit = dto.unit ?? consumption.unit;
      let newQuantityInIngredientUnit: number;
      try {
        newQuantityInIngredientUnit = convertQuantity(
          quantity,
          unit,
          consumption.ingredient.unit,
        );
      } catch (error) {
        if (error instanceof CalculationError) {
          throw new BadRequestException(error.message);
        }
        throw error;
      }

      const updated = await tx.productionConsumption.update({
        where: { id: consumptionId },
        data: {
          ...(dto.quantity !== undefined ? { quantity: dto.quantity } : {}),
          ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
          ...(dto.sourceLot !== undefined ? { sourceLot: dto.sourceLot } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        },
        include: {
          ingredient: { select: { id: true, name: true, unit: true } },
        },
      });

      const delta = newQuantityInIngredientUnit - oldQuantityInIngredientUnit;
      if (Math.abs(delta) > 1e-9) {
        const unitCost =
          consumption.unitPrice === null ? null : Number(consumption.unitPrice);
        if (delta > 0) {
          await this.stock.debit(tx, {
            restaurantId,
            ingredientId: consumption.ingredientId,
            quantity: delta,
            type: StockMovementType.CONSUMPTION,
            unitCost,
            productionOrderId: id,
            productionConsumptionId: consumptionId,
            sheetRevisionId: order.sheetRevisionId,
            createdBy: userId,
            notes: 'Ajuste de consumo',
          });
        } else {
          await this.stock.credit(tx, {
            restaurantId,
            ingredientId: consumption.ingredientId,
            quantity: -delta,
            type: StockMovementType.CONSUMPTION_REVERSAL,
            unitCost,
            productionOrderId: id,
            productionConsumptionId: consumptionId,
            sheetRevisionId: order.sheetRevisionId,
            createdBy: userId,
            notes: 'Ajuste de consumo',
          });
        }
      }

      return this.toConsumption(updated);
    });
  }

  async removeConsumption(
    id: string,
    consumptionId: string,
    userId: string,
    restaurantId: string,
  ): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.productionOrder.findFirst({
        where: { id, restaurantId },
        select: { id: true, status: true, sheetRevisionId: true },
      });
      if (!order) throw new NotFoundException('Lote não encontrado');
      if (order.status !== ProductionStatus.IN_PROGRESS) {
        throw new ConflictException(
          'Consumo só pode ser removido em lote em andamento',
        );
      }

      const consumption = await tx.productionConsumption.findFirst({
        where: { id: consumptionId, orderId: id },
        include: { ingredient: { select: { id: true, unit: true } } },
      });
      if (!consumption) throw new NotFoundException('Consumo não encontrado');

      const result = await tx.productionConsumption.deleteMany({
        where: { id: consumptionId, orderId: id },
      });
      if (result.count === 0)
        throw new NotFoundException('Consumo não encontrado');

      const quantity = convertQuantity(
        Number(consumption.quantity),
        consumption.unit,
        consumption.ingredient.unit,
      );
      await this.stock.credit(tx, {
        restaurantId,
        ingredientId: consumption.ingredientId,
        quantity,
        type: StockMovementType.CONSUMPTION_REVERSAL,
        unitCost:
          consumption.unitPrice === null ? null : Number(consumption.unitPrice),
        productionOrderId: id,
        productionConsumptionId: consumption.id,
        sheetRevisionId: order.sheetRevisionId,
        createdBy: userId,
        notes: 'Remoção de consumo',
      });
    });
  }

  async addControl(
    id: string,
    dto: CreateControlDto,
    restaurantId: string,
  ): Promise<ProductionControlDetail> {
    if (
      dto.limitMin !== undefined &&
      dto.limitMax !== undefined &&
      dto.limitMin > dto.limitMax
    ) {
      throw new BadRequestException('Limite mínimo não pode exceder o máximo');
    }

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.productionOrder.findFirst({
        where: { id, restaurantId },
        select: { id: true, status: true },
      });
      if (!order) throw new NotFoundException('Lote não encontrado');
      if (order.status !== ProductionStatus.IN_PROGRESS) {
        throw new ConflictException(
          'Controle só pode ser registrado em lote em andamento',
        );
      }

      const control = await tx.productionControl.create({
        data: {
          orderId: id,
          type: dto.type,
          measuredAt: new Date(dto.measuredAt),
          value: dto.value,
          unit: dto.unit,
          limitMin: dto.limitMin ?? null,
          limitMax: dto.limitMax ?? null,
          popRef: dto.popRef ?? null,
          operator: dto.operator ?? null,
          action: dto.action ?? null,
          notes: dto.notes ?? null,
        },
      });

      return this.toControl(control);
    });
  }

  private closeData(
    dto: CloseProductionOrderDto,
  ): Prisma.ProductionOrderUpdateManyMutationInput {
    return {
      ...(dto.actualWeight !== undefined
        ? { actualWeight: dto.actualWeight }
        : {}),
      ...(dto.actualPortions !== undefined
        ? { actualPortions: dto.actualPortions }
        : {}),
      ...(dto.rejectedPortions !== undefined
        ? { rejectedPortions: dto.rejectedPortions }
        : {}),
      ...(dto.leftoverDestination !== undefined
        ? { leftoverDestination: dto.leftoverDestination }
        : {}),
      ...(dto.packagingCost !== undefined
        ? { packagingCost: dto.packagingCost }
        : {}),
      ...(dto.otherCosts !== undefined ? { otherCosts: dto.otherCosts } : {}),
      ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
    };
  }

  private auditSnapshot(order: OrderWithRelations) {
    return {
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
      notes: order.notes,
      version: order.version,
    };
  }

  private computeLeftoverWeight(
    actualWeight: number,
    actualPortions: number,
    revision: RevisionPortionFields,
  ): number {
    if (
      revision.standardPortion === null ||
      !(Number(revision.standardPortion) > 0)
    ) {
      throw new BadRequestException(
        'Porção padrão da revisão deve ser maior que zero',
      );
    }
    let portionedWeight: number;
    try {
      portionedWeight = convertQuantity(
        actualPortions * Number(revision.standardPortion),
        revision.portionUnit,
        revision.yieldUnit,
      );
    } catch (error) {
      if (error instanceof CalculationError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
    const raw = actualWeight - portionedWeight;
    if (raw < -LEFTOVER_EPSILON) {
      throw new BadRequestException('Sobra não pode ser negativa');
    }
    return snapNearZero(raw);
  }

  async close(
    id: string,
    dto: CloseProductionOrderDto,
    userId: string,
    restaurantId: string,
  ): Promise<ProductionOrderDetail> {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.productionOrder.findFirst({
        where: { id, restaurantId },
        include: { sheetRevision: true },
      });
      if (!order) throw new NotFoundException('Lote não encontrado');
      if (order.status !== ProductionStatus.IN_PROGRESS) {
        throw new ConflictException(
          'Só é possível fechar um lote em andamento',
        );
      }
      if (dto.actualWeight === undefined || dto.actualPortions === undefined) {
        throw new BadRequestException(
          'Informe peso e porções reais para fechar o lote',
        );
      }
      if (
        dto.rejectedPortions !== undefined &&
        dto.rejectedPortions > dto.actualPortions
      ) {
        throw new BadRequestException(
          'Porções rejeitadas não podem exceder as realizadas',
        );
      }

      const leftoverWeight = this.computeLeftoverWeight(
        dto.actualWeight,
        dto.actualPortions,
        order.sheetRevision,
      );

      const now = new Date();
      const result = await tx.productionOrder.updateMany({
        where: { id, restaurantId, status: ProductionStatus.IN_PROGRESS },
        data: {
          ...this.closeData(dto),
          leftoverWeight,
          status: ProductionStatus.CLOSED,
          closedBy: userId,
          closedAt: now,
          endAt: order.endAt ?? now,
          version: { increment: 1 },
        },
      });

      if (result.count === 0) {
        throw new ConflictException(
          'Só é possível fechar um lote em andamento',
        );
      }

      return this.reloadDetail(tx, id, restaurantId);
    });
  }

  async correct(
    id: string,
    dto: CorrectProductionOrderDto,
    userId: string,
    restaurantId: string,
  ): Promise<ProductionOrderDetail> {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.productionOrder.findFirst({
        where: { id, restaurantId },
        include: ORDER_INCLUDE,
      });
      if (!order) throw new NotFoundException('Lote não encontrado');
      if (order.status !== ProductionStatus.CLOSED) {
        throw new ConflictException('Só é possível corrigir lote fechado');
      }
      if (order.version !== dto.version) {
        throw new ConflictException('Lote alterado por outro usuário');
      }

      const weightChanged =
        dto.actualWeight !== undefined || dto.actualPortions !== undefined;
      let computedLeftover: number | undefined;
      if (weightChanged) {
        const newWeight =
          dto.actualWeight ?? this.numberOrNull(order.actualWeight);
        const newPortions = dto.actualPortions ?? order.actualPortions;
        if (newWeight === null || newPortions === null) {
          throw new BadRequestException(
            'Informe peso e porções reais para calcular a sobra',
          );
        }
        computedLeftover = this.computeLeftoverWeight(
          newWeight,
          newPortions,
          order.sheetRevision,
        );
      }

      const before = this.auditSnapshot(order);
      const result = await tx.productionOrder.updateMany({
        where: {
          id,
          restaurantId,
          status: ProductionStatus.CLOSED,
          version: dto.version,
        },
        data: {
          ...this.closeData(dto),
          ...(computedLeftover !== undefined
            ? { leftoverWeight: computedLeftover }
            : {}),
          ...(dto.equipment !== undefined ? { equipment: dto.equipment } : {}),
          ...(dto.program !== undefined ? { program: dto.program } : {}),
          ...(dto.gn !== undefined ? { gn: dto.gn } : {}),
          ...(dto.batches !== undefined ? { batches: dto.batches } : {}),
          ...(dto.shift !== undefined ? { shift: dto.shift } : {}),
          ...(dto.team !== undefined ? { team: dto.team } : {}),
          version: { increment: 1 },
        },
      });

      if (result.count === 0) {
        throw new ConflictException('Lote alterado por outro usuário');
      }

      const updated = await tx.productionOrder.findFirst({
        where: { id, restaurantId },
        include: ORDER_INCLUDE,
      });
      if (!updated) throw new NotFoundException('Lote não encontrado');
      const after = this.auditSnapshot(updated);

      await tx.auditLog.create({
        data: {
          restaurantId,
          userId,
          entity: 'ProductionOrder',
          entityId: id,
          action: 'CORRECT',
          before,
          after,
        },
      });

      return this.toDetail(updated);
    });
  }

  private async reloadDetail(
    tx: Prisma.TransactionClient,
    id: string,
    restaurantId: string,
  ): Promise<ProductionOrderDetail> {
    const order = await tx.productionOrder.findFirst({
      where: { id, restaurantId },
      include: ORDER_INCLUDE,
    });
    if (!order) throw new NotFoundException('Lote não encontrado');
    return this.toDetail(order);
  }

  private toDetail(
    order: OrderWithRelations,
    includeDeviations = true,
  ): ProductionOrderDetail {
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
        yieldMode: order.sheetRevision.yieldMode,
        standardPortion: this.numberOrNull(order.sheetRevision.standardPortion),
        portionUnit: order.sheetRevision.portionUnit,
        plannedPortions: order.sheetRevision.plannedPortions,
        leftoverPolicy: order.sheetRevision.leftoverPolicy,
        approvedAt: order.sheetRevision.approvedAt,
      },
      consumptions,
      controls: order.controls.map((control) => this.toControl(control)),
      summary,
      ...(includeDeviations ? { deviations: order.deviations } : {}),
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
