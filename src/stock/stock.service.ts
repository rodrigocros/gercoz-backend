import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StockMovementType } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';

type Tx = Prisma.TransactionClient;

export interface StockMutationInput {
  restaurantId: string;
  ingredientId: string;
  /** Quantidade sempre positiva e jáconvertida para a unidade base do insumo. */
  quantity: number;
  type: StockMovementType;
  unitCost?: number | null;
  totalCost?: number | null;
  productionOrderId?: string | null;
  productionConsumptionId?: string | null;
  sheetRevisionId?: string | null;
  purchaseId?: string | null;
  purchaseInvoiceId?: string | null;
  deviationId?: string | null;
  createdBy: string;
  notes?: string | null;
}

export interface StockMovementQuery {
  ingredientId?: string;
  type?: StockMovementType;
  from?: Date;
  to?: Date;
  limit?: number;
}

const round4 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 10000) / 10000;

const numberOrNull = (value: Prisma.Decimal | number | null | undefined) =>
  value === null || value === undefined ? null : Number(value);

const formatQuantity = (value: number): string =>
  value.toLocaleString('pt-BR', { maximumFractionDigits: 4 });

@Injectable()
export class StockService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Debita estoque de forma atômica (update condicional) e registra a
   * movimentação na mesma transação. Bloqueia saldo insuficiente.
   */
  async debit(tx: Tx, input: StockMutationInput) {
    const quantity = round4(input.quantity);
    if (!(quantity > 0)) {
      throw new BadRequestException(
        'Quantidade de estoque deve ser maior que zero',
      );
    }

    const ingredient = await tx.ingredient.findFirst({
      where: { id: input.ingredientId, restaurantId: input.restaurantId },
    });
    if (!ingredient) throw new NotFoundException('Insumo não encontrado');

    const available = round4(Number(ingredient.stock));
    if (available < quantity) {
      throw new ConflictException(
        `Estoque insuficiente para ${ingredient.name}: disponível ${formatQuantity(available)} ${ingredient.unit}, solicitado ${formatQuantity(quantity)} ${ingredient.unit}`,
      );
    }

    const updated = await tx.ingredient.updateMany({
      where: {
        id: input.ingredientId,
        restaurantId: input.restaurantId,
        stock: { gte: quantity },
      },
      data: { stock: { decrement: quantity } },
    });
    if (updated.count === 0) {
      throw new ConflictException(
        `Estoque insuficiente para ${ingredient.name}: o saldo mudou durante a operação. Atualize a página e tente novamente.`,
      );
    }

    const balanceAfter = round4(available - quantity);
    const balanceBefore = available;

    return tx.stockMovement.create({
      data: {
        restaurantId: input.restaurantId,
        ingredientId: input.ingredientId,
        type: input.type,
        quantity,
        unit: ingredient.unit,
        balanceBefore,
        balanceAfter,
        unitCost: input.unitCost ?? null,
        totalCost:
          input.totalCost ??
          (input.unitCost != null
            ? Math.round((input.unitCost * quantity + Number.EPSILON) * 100) /
              100
            : null),
        productionOrderId: input.productionOrderId ?? null,
        productionConsumptionId: input.productionConsumptionId ?? null,
        sheetRevisionId: input.sheetRevisionId ?? null,
        purchaseId: input.purchaseId ?? null,
        purchaseInvoiceId: input.purchaseInvoiceId ?? null,
        deviationId: input.deviationId ?? null,
        createdBy: input.createdBy,
        notes: input.notes ?? null,
      },
    });
  }

  /**
   * Credita estoque e registra a movimentação na mesma transação.
   */
  async credit(tx: Tx, input: StockMutationInput) {
    const quantity = round4(input.quantity);
    if (!(quantity > 0)) {
      throw new BadRequestException(
        'Quantidade de estoque deve ser maior que zero',
      );
    }

    const ingredient = await tx.ingredient.findFirst({
      where: { id: input.ingredientId, restaurantId: input.restaurantId },
    });
    if (!ingredient) throw new NotFoundException('Insumo não encontrado');

    const updated = await tx.ingredient.update({
      where: { id: input.ingredientId },
      data: { stock: { increment: quantity } },
    });
    const balanceAfter = round4(Number(updated.stock));
    const balanceBefore = round4(balanceAfter - quantity);

    return tx.stockMovement.create({
      data: {
        restaurantId: input.restaurantId,
        ingredientId: input.ingredientId,
        type: input.type,
        quantity,
        unit: ingredient.unit,
        balanceBefore,
        balanceAfter,
        unitCost: input.unitCost ?? null,
        totalCost:
          input.totalCost ??
          (input.unitCost != null
            ? Math.round((input.unitCost * quantity + Number.EPSILON) * 100) /
              100
            : null),
        productionOrderId: input.productionOrderId ?? null,
        productionConsumptionId: input.productionConsumptionId ?? null,
        sheetRevisionId: input.sheetRevisionId ?? null,
        purchaseId: input.purchaseId ?? null,
        purchaseInvoiceId: input.purchaseInvoiceId ?? null,
        deviationId: input.deviationId ?? null,
        createdBy: input.createdBy,
        notes: input.notes ?? null,
      },
    });
  }

  /**
   * Define o saldo contado do insumo e registra um ajuste de inventário na
   * mesma transação. A quantidade da movimentação é a diferença absoluta.
   */
  async adjust(
    tx: Tx,
    input: {
      restaurantId: string;
      ingredientId: string;
      quantity: number;
      type: StockMovementType;
      createdBy: string;
      notes?: string | null;
      deviationId?: string | null;
    },
  ) {
    const target = round4(input.quantity);
    if (!(target >= 0)) {
      throw new BadRequestException(
        'Quantidade de estoque deve ser maior ou igual a zero',
      );
    }

    const ingredient = await tx.ingredient.findFirst({
      where: { id: input.ingredientId, restaurantId: input.restaurantId },
    });
    if (!ingredient) throw new NotFoundException('Insumo não encontrado');

    const balanceBefore = round4(Number(ingredient.stock));
    if (balanceBefore === target) {
      throw new BadRequestException('O saldo informado é igual ao saldo atual');
    }

    const updated = await tx.ingredient.update({
      where: { id: input.ingredientId },
      data: { stock: target },
    });
    const balanceAfter = round4(Number(updated.stock));
    const delta = Math.abs(balanceAfter - balanceBefore);
    const unitCost =
      ingredient.costPrice === undefined || ingredient.costPrice === null
        ? null
        : Number(ingredient.costPrice);

    return tx.stockMovement.create({
      data: {
        restaurantId: input.restaurantId,
        ingredientId: input.ingredientId,
        type: input.type,
        quantity: delta,
        unit: ingredient.unit,
        balanceBefore,
        balanceAfter,
        unitCost,
        totalCost:
          unitCost === null
            ? null
            : Math.round((unitCost * delta + Number.EPSILON) * 100) / 100,
        deviationId: input.deviationId ?? null,
        createdBy: input.createdBy,
        notes: input.notes ?? null,
      },
    });
  }

  async list(restaurantId: string, query: StockMovementQuery) {
    const limit = Math.min(Math.max(query.limit ?? 200, 1), 500);
    return this.prisma.stockMovement.findMany({
      where: {
        restaurantId,
        ...(query.ingredientId ? { ingredientId: query.ingredientId } : {}),
        ...(query.type ? { type: query.type } : {}),
        ...(query.from || query.to
          ? {
              createdAt: {
                ...(query.from ? { gte: query.from } : {}),
                ...(query.to ? { lte: query.to } : {}),
              },
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        ingredient: { select: { id: true, name: true, unit: true } },
        user: { select: { id: true, name: true } },
        productionOrder: { select: { id: true, code: true } },
        purchaseInvoice: {
          select: {
            id: true,
            invoiceNumber: true,
            supplier: { select: { id: true, name: true } },
          },
        },
        purchase: {
          select: {
            id: true,
            invoiceNumber: true,
            supplier: { select: { id: true, name: true } },
          },
        },
        deviation: { select: { id: true, code: true } },
      },
    });
  }

  /** Usado apenas para obter o saldo atual dentro de transações. */
  static round4(value: number): number {
    return round4(value);
  }

  static numberOrNull(value: Prisma.Decimal | number | null | undefined) {
    return numberOrNull(value);
  }
}
