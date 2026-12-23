import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  Prisma,
  PurchaseSource,
  StockMovementType,
  Unit,
} from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { StockService } from '../stock/stock.service';
import { PurchaseInvoicesService } from './purchase-invoices.service';

const ingredient = {
  id: 'ing-1',
  restaurantId: 'rest-1',
  name: 'Frango',
  unit: Unit.KG,
  costPrice: new Prisma.Decimal(10),
  supplierId: null,
  stock: new Prisma.Decimal(0),
};

const supplier = { id: 'sup-1', restaurantId: 'rest-1', name: 'Distribuidora' };

const invoiceFixture = {
  id: 'inv-1',
  restaurantId: 'rest-1',
  supplierId: 'sup-1',
  invoiceNumber: 'NF-1',
  totalValue: new Prisma.Decimal(440),
};

const purchaseFixture = {
  id: 'pur-1',
  restaurantId: 'rest-1',
  ingredientId: 'ing-1',
  supplierId: 'sup-1',
  invoiceId: 'inv-1',
  quantity: new Prisma.Decimal(10),
  unit: Unit.KG,
  unitPrice: new Prisma.Decimal(11),
  totalValue: new Prisma.Decimal(110),
  purchasedAt: new Date('2026-12-20T10:00:00Z'),
  invoiceNumber: 'NF-1',
  createdBy: 'user-1',
  ingredient,
};

const mockPrisma = {
  supplier: { findFirst: jest.fn() },
  ingredient: { findMany: jest.fn() },
  purchase: { findFirst: jest.fn() },
  purchaseInvoice: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    delete: jest.fn(),
  },
  ingredientPriceHistory: { create: jest.fn() },
  stockMovement: { create: jest.fn() },
  $transaction: jest.fn(),
};

const tx = {
  purchaseInvoice: {
    create: jest.fn(),
    delete: jest.fn(),
    findUnique: jest.fn(),
  },
  purchase: { create: jest.fn(), findFirst: jest.fn() },
  ingredient: { update: jest.fn() },
  ingredientPriceHistory: { create: jest.fn() },
};

const mockStock = { credit: jest.fn(), debit: jest.fn() };
const mockEventEmitter = { emit: jest.fn() };

const validDto = {
  supplierId: 'sup-1',
  invoiceNumber: 'NF-1',
  purchasedAt: '2026-12-20T10:00:00Z',
  freight: 40,
  items: [{ ingredientId: 'ing-1', quantity: 10, unitPrice: 10 }],
};

describe('PurchaseInvoicesService', () => {
  let service: PurchaseInvoicesService;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPrisma.supplier.findFirst.mockResolvedValue(supplier);
    mockPrisma.ingredient.findMany.mockResolvedValue([ingredient]);
    mockPrisma.purchaseInvoice.findFirst.mockResolvedValue(null);
    mockPrisma.$transaction.mockImplementation(async (cb: any) => cb(tx));
    tx.purchaseInvoice.create.mockResolvedValue(invoiceFixture);
    tx.purchase.create.mockImplementation(async ({ data }: any) => ({
      ...purchaseFixture,
      ...data,
    }));
    tx.purchase.findFirst.mockResolvedValue({
      id: 'pur-1',
      supplierId: 'sup-1',
      unitPrice: 14,
    });
    tx.ingredient.update.mockResolvedValue({ ...ingredient, costPrice: 11 });
    tx.purchaseInvoice.findUnique.mockResolvedValue({
      ...invoiceFixture,
      supplier,
      purchases: [purchaseFixture],
    });
    mockStock.credit.mockResolvedValue({});
    mockStock.debit.mockResolvedValue({});

    service = new PurchaseInvoicesService(
      mockPrisma as unknown as PrismaService,
      mockStock as unknown as StockService,
      mockEventEmitter as unknown as EventEmitter2,
    );
  });

  describe('create', () => {
    it('cria nota, compras com rateio, credita estoque e atualiza custo do insumo', async () => {
      await service.create(validDto, 'user-1', 'rest-1');

      expect(tx.purchaseInvoice.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            restaurantId: 'rest-1',
            supplierId: 'sup-1',
            invoiceNumber: 'NF-1',
            freight: 40,
            totalValue: 140,
            createdBy: 'user-1',
          }),
        }),
      );
      expect(tx.purchase.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            ingredientId: 'ing-1',
            invoiceId: 'inv-1',
            quantity: 10,
            unit: Unit.KG,
            unitPrice: 14,
            totalValue: 140,
            source: PurchaseSource.INVOICE,
            invoiceNumber: 'NF-1',
          }),
        }),
      );
      expect(mockStock.credit).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          restaurantId: 'rest-1',
          ingredientId: 'ing-1',
          quantity: 10,
          type: StockMovementType.PURCHASE,
          unitCost: 14,
          totalCost: 140,
          purchaseId: 'pur-1',
          purchaseInvoiceId: 'inv-1',
          createdBy: 'user-1',
        }),
      );
      expect(tx.ingredient.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ costPrice: 14, supplierId: 'sup-1' }),
        }),
      );
      expect(tx.ingredientPriceHistory.create).toHaveBeenCalled();
      expect(mockEventEmitter.emit).toHaveBeenCalledWith(
        'ingredient.price_updated',
        { ingredientId: 'ing-1', newCostPrice: 14 },
      );
    });

    it('recusa nota sem itens', async () => {
      await expect(
        service.create({ ...validDto, items: [] }, 'user-1', 'rest-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('recusa insumo repetido na mesma nota', async () => {
      await expect(
        service.create(
          {
            ...validDto,
            items: [
              { ingredientId: 'ing-1', quantity: 1, unitPrice: 1 },
              { ingredientId: 'ing-1', quantity: 2, unitPrice: 1 },
            ],
          },
          'user-1',
          'rest-1',
        ),
      ).rejects.toThrow(/mais de uma vez/);
    });

    it('recusa fornecedor inexistente', async () => {
      mockPrisma.supplier.findFirst.mockResolvedValue(null);
      await expect(
        service.create(validDto, 'user-1', 'rest-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('recusa insumo inexistente', async () => {
      mockPrisma.ingredient.findMany.mockResolvedValue([]);
      await expect(
        service.create(validDto, 'user-1', 'rest-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('recusa número de nota duplicado no mesmo fornecedor', async () => {
      mockPrisma.purchaseInvoice.findFirst.mockResolvedValue({ id: 'other' });
      await expect(
        service.create(validDto, 'user-1', 'rest-1'),
      ).rejects.toThrow(ConflictException);
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('recusa validade inválida no item', async () => {
      await expect(
        service.create(
          {
            ...validDto,
            items: [{ ...validDto.items[0], expiryDate: 'não-é-data' }],
          },
          'user-1',
          'rest-1',
        ),
      ).rejects.toThrow(/validade/);
    });
  });

  describe('findAll / findOne', () => {
    it('lista somente notas do restaurante', async () => {
      mockPrisma.purchaseInvoice.findMany.mockResolvedValue([]);
      await service.findAll('rest-1');
      expect(mockPrisma.purchaseInvoice.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { restaurantId: 'rest-1' } }),
      );
    });

    it('recusa detalhe de nota de outro restaurante', async () => {
      mockPrisma.purchaseInvoice.findFirst.mockResolvedValue(null);
      await expect(service.findOne('inv-x', 'rest-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    beforeEach(() => {
      mockPrisma.purchaseInvoice.findFirst.mockResolvedValue({
        ...invoiceFixture,
        purchases: [purchaseFixture],
      });
    });

    it('estorna estoque, exclui a nota e recalcula custo do insumo', async () => {
      tx.purchase.findFirst.mockResolvedValue(null);
      tx.ingredient.update.mockResolvedValue({ ...ingredient, costPrice: 0 });

      await service.remove('inv-1', 'user-1', 'rest-1');

      expect(mockStock.debit).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          restaurantId: 'rest-1',
          ingredientId: 'ing-1',
          quantity: 10,
          type: StockMovementType.PURCHASE_REVERSAL,
          purchaseId: 'pur-1',
          purchaseInvoiceId: 'inv-1',
          createdBy: 'user-1',
        }),
      );
      expect(tx.purchaseInvoice.delete).toHaveBeenCalledWith({
        where: { id: 'inv-1' },
      });
      expect(tx.ingredient.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ costPrice: 0, supplierId: null }),
        }),
      );
    });

    it('bloqueia quando o estoque já foi consumido (débito insuficiente)', async () => {
      mockStock.debit.mockRejectedValueOnce(
        new ConflictException('Estoque insuficiente para Frango'),
      );

      await expect(service.remove('inv-1', 'user-1', 'rest-1')).rejects.toThrow(
        ConflictException,
      );
      expect(tx.purchaseInvoice.delete).not.toHaveBeenCalled();
    });

    it('recusa remover nota inexistente', async () => {
      mockPrisma.purchaseInvoice.findFirst.mockResolvedValue(null);
      await expect(service.remove('inv-x', 'user-1', 'rest-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
