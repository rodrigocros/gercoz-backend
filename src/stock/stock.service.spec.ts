import { ConflictException } from '@nestjs/common';
import { StockMovementType, Unit } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { StockService } from './stock.service';

describe('StockService', () => {
  const tx = {
    ingredient: {
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
    },
    stockMovement: { create: jest.fn() },
  };
  const prisma = {
    ...tx,
    stockMovement: { ...tx.stockMovement, findMany: jest.fn() },
  } as unknown as PrismaService;
  let service: StockService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new StockService(prisma);
  });

  const ingredient = (stock = 10) => ({
    id: 'ing-1',
    restaurantId: 'rest-1',
    name: 'Arroz',
    unit: Unit.KG,
    stock,
  });

  it('10 kg → consome 1 kg: debita estoque para 9 kg e registra saldo antes/depois', async () => {
    tx.ingredient.findFirst.mockResolvedValue(ingredient(10));
    tx.ingredient.updateMany.mockResolvedValue({ count: 1 });
    tx.stockMovement.create.mockImplementation(async ({ data }) => data);

    const result = await service.debit(tx as any, {
      restaurantId: 'rest-1',
      ingredientId: 'ing-1',
      quantity: 1,
      type: StockMovementType.CONSUMPTION,
      unitCost: 5,
      productionOrderId: 'order-1',
      productionConsumptionId: 'cons-1',
      sheetRevisionId: 'rev-1',
      createdBy: 'user-1',
    });

    expect(tx.ingredient.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'ing-1',
        restaurantId: 'rest-1',
        stock: { gte: 1 },
      },
      data: { stock: { decrement: 1 } },
    });
    expect(result).toMatchObject({
      type: StockMovementType.CONSUMPTION,
      quantity: 1,
      unit: Unit.KG,
      balanceBefore: 10,
      balanceAfter: 9,
      unitCost: 5,
      totalCost: 5,
      productionOrderId: 'order-1',
      productionConsumptionId: 'cons-1',
    });
  });

  it('bloqueia débito sem estoque suficiente e não grava movimentação', async () => {
    tx.ingredient.findFirst.mockResolvedValue(ingredient(0.5));

    await expect(
      service.debit(tx as any, {
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        quantity: 1,
        type: StockMovementType.CONSUMPTION,
        createdBy: 'user-1',
      }),
    ).rejects.toThrow(ConflictException);

    expect(tx.ingredient.updateMany).not.toHaveBeenCalled();
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });

  it('bloqueia débito quando o saldo muda durante a operação (guarda condicional)', async () => {
    tx.ingredient.findFirst.mockResolvedValue(ingredient(10));
    tx.ingredient.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.debit(tx as any, {
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        quantity: 1,
        type: StockMovementType.CONSUMPTION,
        createdBy: 'user-1',
      }),
    ).rejects.toThrow(ConflictException);
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });

  it('lista movimentações com filtros, limite e vínculos', async () => {
    const findMany = prisma.stockMovement.findMany as jest.Mock;
    findMany.mockResolvedValue([]);

    await service.list('rest-1', {
      ingredientId: 'ing-1',
      type: StockMovementType.CONSUMPTION,
      from: new Date('2026-12-01T00:00:00Z'),
      to: new Date('2026-12-31T23:59:59Z'),
      limit: 50,
    });

    expect(findMany).toHaveBeenCalledWith({
      where: {
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        type: StockMovementType.CONSUMPTION,
        createdAt: {
          gte: new Date('2026-12-01T00:00:00Z'),
          lte: new Date('2026-12-31T23:59:59Z'),
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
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
  });

  it('credita estoque e registra movimentação de compra', async () => {
    tx.ingredient.findFirst.mockResolvedValue(ingredient(9));
    tx.ingredient.update.mockResolvedValue(ingredient(10));
    tx.stockMovement.create.mockImplementation(async ({ data }) => data);

    const result = await service.credit(tx as any, {
      restaurantId: 'rest-1',
      ingredientId: 'ing-1',
      quantity: 1,
      type: StockMovementType.PURCHASE,
      unitCost: 5,
      purchaseId: 'pur-1',
      purchaseInvoiceId: 'inv-1',
      createdBy: 'user-1',
    });

    expect(tx.ingredient.update).toHaveBeenCalledWith({
      where: { id: 'ing-1' },
      data: { stock: { increment: 1 } },
    });
    expect(result).toMatchObject({
      type: StockMovementType.PURCHASE,
      balanceBefore: 9,
      balanceAfter: 10,
      purchaseId: 'pur-1',
      purchaseInvoiceId: 'inv-1',
      totalCost: 5,
    });
  });
});

describe('StockService — ajuste de inventário', () => {
  const tx = {
    ingredient: { findFirst: jest.fn(), update: jest.fn() },
    stockMovement: { create: jest.fn() },
  };
  const service = new StockService({
    stockMovement: { findMany: jest.fn() },
  } as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('define o saldo contado e registra ADJUSTMENT com a diferença', async () => {
    tx.ingredient.findFirst.mockResolvedValue({
      id: 'ing-1',
      restaurantId: 'rest-1',
      name: 'Arroz',
      unit: Unit.KG,
      stock: 10,
      costPrice: 5,
    });
    tx.ingredient.update.mockResolvedValue({ stock: 7 });
    tx.stockMovement.create.mockImplementation(async ({ data }) => data);

    const result = await service.adjust(tx as any, {
      restaurantId: 'rest-1',
      ingredientId: 'ing-1',
      quantity: 7,
      type: StockMovementType.ADJUSTMENT,
      createdBy: 'user-1',
      notes: 'Inventário',
    });

    expect(tx.ingredient.update).toHaveBeenCalledWith({
      where: { id: 'ing-1' },
      data: { stock: 7 },
    });
    expect(result).toMatchObject({
      type: StockMovementType.ADJUSTMENT,
      quantity: 3,
      balanceBefore: 10,
      balanceAfter: 7,
      unitCost: 5,
      totalCost: 15,
      notes: 'Inventário',
    });
  });

  it('recusa saldo igual ao atual sem gravar movimentação', async () => {
    tx.ingredient.findFirst.mockResolvedValue({
      id: 'ing-1',
      restaurantId: 'rest-1',
      name: 'Arroz',
      unit: Unit.KG,
      stock: 10,
      costPrice: 5,
    });

    await expect(
      service.adjust(tx as any, {
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        quantity: 10,
        type: StockMovementType.ADJUSTMENT,
        createdBy: 'user-1',
      }),
    ).rejects.toThrow('O saldo informado é igual ao saldo atual');
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });

  it('recusa saldo negativo', async () => {
    await expect(
      service.adjust(tx as any, {
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        quantity: -1,
        type: StockMovementType.ADJUSTMENT,
        createdBy: 'user-1',
      }),
    ).rejects.toThrow('Quantidade de estoque deve ser maior ou igual a zero');
  });
});
