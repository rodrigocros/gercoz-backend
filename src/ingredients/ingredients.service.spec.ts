import { Test, TestingModule } from '@nestjs/testing';
import { IngredientsService } from './ingredients.service';
import { PrismaService } from '../common/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, Unit } from '@prisma/client';

const existingIngredient = {
  id: 'ing-1', restaurantId: 'rest-1', name: 'Flour',
  unit: Unit.KG, costPrice: 2.5, stock: 10, minStock: 2,
  isActive: true, description: null, supplierId: null,
  expiryDate: null, createdAt: new Date(), updatedAt: new Date(),
};

const purchaseFixture = {
  id: 'pur-1', restaurantId: 'rest-1', ingredientId: 'ing-1', supplierId: 'sup-1',
  quantity: 5, unit: Unit.KG, unitPrice: 0.5, totalValue: 2.5,
  purchasedAt: new Date(), source: 'MANUAL', notes: null,
  createdBy: 'user-1', createdAt: new Date(),
  supplier: { id: 'sup-1', name: 'Distribuidora ABC' },
};

const mockPrisma = {
  ingredient: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
  ingredientPriceHistory: { create: jest.fn(), findMany: jest.fn() },
  supplier: { findFirst: jest.fn() },
  purchase: { create: jest.fn(), findMany: jest.fn(), findFirst: jest.fn(), delete: jest.fn(), count: jest.fn() },
  $transaction: jest.fn(async (cb: any) => cb(mockPrisma)),
};

const mockEventEmitter = { emit: jest.fn() };

describe('IngredientsService', () => {
  let service: IngredientsService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IngredientsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: EventEmitter2, useValue: mockEventEmitter },
      ],
    }).compile();
    service = module.get<IngredientsService>(IngredientsService);
  });

  describe('findAll', () => {
    it('passes restaurantId to prisma where clause', async () => {
      mockPrisma.ingredient.findMany.mockResolvedValue([]);
      await service.findAll({}, 'rest-1');
      expect(mockPrisma.ingredient.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ restaurantId: 'rest-1' }) }),
      );
    });

    it('inclui supplier e purchaseCount no findAll', async () => {
      mockPrisma.ingredient.findMany.mockResolvedValue([
        { ...existingIngredient, supplier: { id: 'sup-1', name: 'Distribuidora ABC' }, _count: { purchases: 5 } },
      ]);
      const result = await service.findAll({}, 'rest-1');
      expect(mockPrisma.ingredient.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            supplier: true,
            _count: { select: { purchases: true } },
          }),
        }),
      );
      expect(result[0].purchaseCount).toBe(5);
      expect(result[0].supplier).toEqual({ id: 'sup-1', name: 'Distribuidora ABC' });
      expect(result[0]).not.toHaveProperty('_count');
    });

    it('busca por nome sem diferenciar maiúsculas', async () => {
      mockPrisma.ingredient.findMany.mockResolvedValue([]);
      await service.findAll({ name: 'farinha' }, 'rest-1');
      expect(mockPrisma.ingredient.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            name: { contains: 'farinha', mode: 'insensitive' },
          }),
        }),
      );
    });
  });

  describe('findOne', () => {
    it('inclui supplier e purchaseCount', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue({
        ...existingIngredient,
        supplier: { id: 'sup-1', name: 'Distribuidora ABC' },
        _count: { purchases: 3 },
        priceHistory: [],
      });
      const result = await service.findOne('ing-1', 'rest-1');
      expect(mockPrisma.ingredient.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            supplier: true,
            _count: { select: { purchases: true } },
            priceHistory: expect.objectContaining({ include: { supplier: true } }),
          }),
        }),
      );
      expect(result.purchaseCount).toBe(3);
      expect(result.supplier).toEqual({ id: 'sup-1', name: 'Distribuidora ABC' });
      expect(result).not.toHaveProperty('_count');
    });

    it('lança NotFoundException ao não encontrar ingrediente', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(null);
      await expect(service.findOne('bad-id', 'rest-1')).rejects.toThrow(NotFoundException);
    });

    it('não encontra ingrediente de outro restaurante', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(null);
      await expect(service.findOne('ing-1', 'rest-2')).rejects.toBeInstanceOf(NotFoundException);
      expect(mockPrisma.ingredient.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ id: 'ing-1', restaurantId: 'rest-2' }) }),
      );
    });
  });

  describe('getPriceHistory', () => {
    it('retorna todo o histórico sem limite de registros', async () => {
      const history = Array.from({ length: 12 }, (_, i) => ({
        id: `h-${i}`,
        ingredientId: 'ing-1',
        supplierId: null,
        price: 2.5 + i,
        changedBy: 'user-1',
        changedAt: new Date(),
        supplier: null,
        user: { id: 'user-1', name: 'User' },
      }));
      mockPrisma.ingredient.findFirst.mockResolvedValue(existingIngredient);
      mockPrisma.ingredientPriceHistory.findMany.mockResolvedValue(history);
      const result = await service.getPriceHistory('ing-1', 'rest-1');
      expect(result).toHaveLength(12);
      expect(mockPrisma.ingredientPriceHistory.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { ingredientId: 'ing-1' },
          include: { supplier: true, user: true },
          orderBy: { changedAt: 'desc' },
        }),
      );
      expect(mockPrisma.ingredientPriceHistory.findMany.mock.calls[0][0]).not.toHaveProperty('take');
    });

    it('ordena desc e inclui supplier', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(existingIngredient);
      mockPrisma.ingredientPriceHistory.findMany.mockResolvedValue([]);
      await service.getPriceHistory('ing-1', 'rest-1');
      expect(mockPrisma.ingredientPriceHistory.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: { supplier: true, user: true },
          orderBy: { changedAt: 'desc' },
        }),
      );
    });

    it('lança NotFoundException para ingrediente de outro restaurante sem consultar histórico', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(null);
      await expect(service.getPriceHistory('ing-1', 'rest-other')).rejects.toThrow(NotFoundException);
      expect(mockPrisma.ingredientPriceHistory.findMany).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('should include restaurantId from caller in prisma create', async () => {
      mockPrisma.ingredient.create.mockResolvedValue({ ...existingIngredient });
      await service.create(
        { name: 'Flour', unit: Unit.KG, costPrice: 2.5 },
        'user-1',
        'rest-1',
      );
      expect(mockPrisma.ingredient.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ restaurantId: 'rest-1' }),
      });
    });

    it('valida fornecedor do restaurante ao criar com supplierId', async () => {
      mockPrisma.supplier.findFirst.mockResolvedValue({ id: 'sup-1', restaurantId: 'rest-1', name: 'Distribuidora ABC' });
      mockPrisma.ingredient.create.mockResolvedValue({ ...existingIngredient, supplierId: 'sup-1' });
      await service.create(
        { name: 'Flour', unit: Unit.KG, costPrice: 2.5, supplierId: 'sup-1' },
        'user-1',
        'rest-1',
      );
      expect(mockPrisma.supplier.findFirst).toHaveBeenCalledWith({
        where: { id: 'sup-1', restaurantId: 'rest-1' },
      });
      expect(mockPrisma.ingredient.create).toHaveBeenCalled();
    });

    it('lança NotFoundException ao criar com supplierId de outro restaurante', async () => {
      mockPrisma.supplier.findFirst.mockResolvedValue(null);
      await expect(
        service.create(
          { name: 'Flour', unit: Unit.KG, costPrice: 2.5, supplierId: 'sup-1' },
          'user-1',
          'rest-1',
        ),
      ).rejects.toThrow(NotFoundException);
      expect(mockPrisma.ingredient.create).not.toHaveBeenCalled();
    });

    it('normaliza supplierId vazio para null sem validar fornecedor', async () => {
      mockPrisma.ingredient.create.mockResolvedValue({ ...existingIngredient });
      await service.create(
        { name: 'Flour', unit: Unit.KG, costPrice: 2.5, supplierId: '' },
        'user-1',
        'rest-1',
      );
      expect(mockPrisma.supplier.findFirst).not.toHaveBeenCalled();
      expect(mockPrisma.ingredient.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ supplierId: null, restaurantId: 'rest-1' }),
      });
    });

    it('cria insumo sem custo e sem fornecedor definindo costPrice 0', async () => {
      mockPrisma.ingredient.create.mockResolvedValue({ ...existingIngredient, costPrice: 0 });
      await service.create(
        { name: 'Flour', unit: Unit.KG },
        'user-1',
        'rest-1',
      );
      expect(mockPrisma.ingredient.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          costPrice: 0,
          supplierId: null,
          restaurantId: 'rest-1',
        }),
      });
    });
  });

  describe('update', () => {
    it('should emit ingredient.price_updated when costPrice changes', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(existingIngredient);
      mockPrisma.ingredient.update.mockResolvedValue({ ...existingIngredient, costPrice: 3.5 });
      mockPrisma.ingredientPriceHistory.create.mockResolvedValue({});
      await service.update('ing-1', { costPrice: 3.5 }, 'user-1', 'rest-1');
      expect(mockEventEmitter.emit).toHaveBeenCalledWith('ingredient.price_updated', { ingredientId: 'ing-1', newCostPrice: 3.5 });
    });

    it('should create IngredientPriceHistory when costPrice changes', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(existingIngredient);
      mockPrisma.ingredient.update.mockResolvedValue({ ...existingIngredient, costPrice: 4.0 });
      mockPrisma.ingredientPriceHistory.create.mockResolvedValue({});
      await service.update('ing-1', { costPrice: 4.0 }, 'user-1', 'rest-1');
      expect(mockPrisma.ingredientPriceHistory.create).toHaveBeenCalledWith({
        data: { ingredientId: 'ing-1', price: 4.0, changedBy: 'user-1', supplierId: null },
      });
    });

    it('should NOT emit event when costPrice is unchanged', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(existingIngredient);
      mockPrisma.ingredient.update.mockResolvedValue(existingIngredient);
      await service.update('ing-1', { name: 'Wheat Flour' }, 'user-1', 'rest-1');
      expect(mockEventEmitter.emit).not.toHaveBeenCalled();
      expect(mockPrisma.ingredientPriceHistory.create).not.toHaveBeenCalled();
    });

    it('não grava histórico quando costPrice Decimal é igual ao DTO numérico', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue({ ...existingIngredient, costPrice: new Prisma.Decimal('2.5') });
      mockPrisma.ingredient.update.mockResolvedValue({ ...existingIngredient, costPrice: 2.5 });
      await service.update('ing-1', { costPrice: 2.5 }, 'user-1', 'rest-1');
      expect(mockPrisma.ingredientPriceHistory.create).not.toHaveBeenCalled();
      expect(mockEventEmitter.emit).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException if ingredient does not exist', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(null);
      await expect(service.update('bad-id', { name: 'X' }, 'user-1', 'rest-1')).rejects.toThrow(NotFoundException);
    });

    it('recusa troca de unidade quando existem compras', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue({ ...existingIngredient, unit: Unit.KG, supplierId: 'sup-1' });
      mockPrisma.purchase.count.mockResolvedValue(2);
      await expect(service.update('ing-1', { unit: Unit.UN }, 'user-1', 'rest-1')).rejects.toThrow(ConflictException);
      expect(mockPrisma.ingredient.update).not.toHaveBeenCalled();
    });

    it('permite troca de unidade sem compras', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(existingIngredient);
      mockPrisma.purchase.count.mockResolvedValue(0);
      mockPrisma.ingredient.update.mockResolvedValue({ ...existingIngredient, unit: Unit.UN });
      await service.update('ing-1', { unit: Unit.UN }, 'user-1', 'rest-1');
      expect(mockPrisma.ingredient.update).toHaveBeenCalled();
      expect(mockPrisma.purchase.count).toHaveBeenCalledWith({
        where: { ingredientId: 'ing-1', restaurantId: 'rest-1' },
      });
    });

    it('grava supplierId no histórico ao mudar só o fornecedor, sem emitir evento de preço', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(existingIngredient);
      mockPrisma.supplier.findFirst.mockResolvedValue({ id: 'sup-1', restaurantId: 'rest-1', name: 'Distribuidora ABC' });
      mockPrisma.ingredient.update.mockResolvedValue({ ...existingIngredient, supplierId: 'sup-1' });
      mockPrisma.ingredientPriceHistory.create.mockResolvedValue({});
      await service.update('ing-1', { supplierId: 'sup-1' }, 'user-1', 'rest-1');
      expect(mockPrisma.ingredientPriceHistory.create).toHaveBeenCalledWith({
        data: { ingredientId: 'ing-1', price: 2.5, changedBy: 'user-1', supplierId: 'sup-1' },
      });
      expect(mockEventEmitter.emit).not.toHaveBeenCalled();
    });

    it('lança NotFoundException ao atualizar com supplierId de outro restaurante', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(existingIngredient);
      mockPrisma.supplier.findFirst.mockResolvedValue(null);
      await expect(
        service.update('ing-1', { supplierId: 'sup-x' }, 'user-1', 'rest-1'),
      ).rejects.toThrow(NotFoundException);
      expect(mockPrisma.ingredient.update).not.toHaveBeenCalled();
    });

    it('limpa vínculo com supplierId vazio sem retornar 404', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue({ ...existingIngredient, supplierId: 'sup-1' });
      mockPrisma.ingredient.update.mockResolvedValue({ ...existingIngredient, supplierId: null });
      mockPrisma.ingredientPriceHistory.create.mockResolvedValue({});
      await service.update('ing-1', { supplierId: '' }, 'user-1', 'rest-1');
      expect(mockPrisma.supplier.findFirst).not.toHaveBeenCalled();
      expect(mockPrisma.ingredient.update).toHaveBeenCalledWith({
        where: { id: 'ing-1' },
        data: expect.objectContaining({ supplierId: null }),
      });
      expect(mockPrisma.ingredientPriceHistory.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ supplierId: null }),
      });
    });
  });

  describe('remove', () => {
    it('should soft delete ingredient by setting isActive=false', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(existingIngredient);
      mockPrisma.ingredient.update.mockResolvedValue({ ...existingIngredient, isActive: false });
      await service.remove('ing-1', 'rest-1');
      expect(mockPrisma.ingredient.update).toHaveBeenCalledWith({ where: { id: 'ing-1' }, data: { isActive: false } });
    });

    it('should throw NotFoundException if ingredient does not exist', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(null);
      await expect(service.remove('bad-id', 'rest-1')).rejects.toThrow(NotFoundException);
    });

    it('scopes removal to restaurantId', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(null);
      await expect(service.remove('ing-1', 'rest-other')).rejects.toThrow(NotFoundException);
      expect(mockPrisma.ingredient.update).not.toHaveBeenCalled();
    });
  });

  describe('createPurchase', () => {
    const supplier = { id: 'sup-1', restaurantId: 'rest-1', name: 'Distribuidora ABC' };

    it('cria compra com unitPrice = totalValue / quantity e incrementa o estoque', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(existingIngredient);
      mockPrisma.supplier.findFirst.mockResolvedValue(supplier);
      mockPrisma.purchase.create.mockResolvedValue({ ...purchaseFixture, unitPrice: 0.5 });
      mockPrisma.ingredient.update.mockResolvedValue({ ...existingIngredient, stock: 20 });

      const result = await service.createPurchase(
        'ing-1',
        { supplierId: 'sup-1', quantity: 10, totalValue: 5 },
        'user-1',
        'rest-1',
      );

      expect(mockPrisma.purchase.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            restaurantId: 'rest-1',
            ingredientId: 'ing-1',
            supplierId: 'sup-1',
            quantity: 10,
            unit: Unit.KG,
            unitPrice: 0.5,
            totalValue: 5,
            source: 'MANUAL',
            createdBy: 'user-1',
          }),
          include: { supplier: true },
        }),
      );
      expect(mockPrisma.ingredient.update).toHaveBeenCalledWith({
        where: { id: 'ing-1' },
        data: { stock: { increment: 10 }, costPrice: 0.5, supplierId: 'sup-1' },
      });
      expect(result).toEqual(expect.objectContaining({ unitPrice: 0.5 }));
    });

    it('atualiza custo e fornecedor do insumo a partir da compra e registra histórico', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(existingIngredient);
      mockPrisma.supplier.findFirst.mockResolvedValue(supplier);
      mockPrisma.purchase.findFirst.mockResolvedValue(null);
      mockPrisma.purchase.create.mockResolvedValue({ ...purchaseFixture, unitPrice: 0.5 });
      mockPrisma.ingredient.update.mockResolvedValue({ ...existingIngredient, stock: 20 });
      mockPrisma.ingredientPriceHistory.create.mockResolvedValue({});

      await service.createPurchase(
        'ing-1',
        { supplierId: 'sup-1', quantity: 10, totalValue: 5 },
        'user-1',
        'rest-1',
      );

      expect(mockPrisma.ingredient.update).toHaveBeenCalledWith({
        where: { id: 'ing-1' },
        data: { stock: { increment: 10 }, costPrice: 0.5, supplierId: 'sup-1' },
      });
      expect(mockPrisma.ingredientPriceHistory.create).toHaveBeenCalledWith({
        data: { ingredientId: 'ing-1', price: 0.5, changedBy: 'user-1', supplierId: 'sup-1' },
      });
      expect(mockEventEmitter.emit).toHaveBeenCalledWith('ingredient.price_updated', {
        ingredientId: 'ing-1',
        newCostPrice: 0.5,
      });
    });

    it('não sobrescreve custo/fornecedor ao registrar compra mais antiga que a última', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(existingIngredient);
      mockPrisma.supplier.findFirst.mockResolvedValue(supplier);
      mockPrisma.purchase.findFirst.mockResolvedValue({
        ...purchaseFixture,
        purchasedAt: new Date('2026-02-01T12:00:00Z'),
      });
      mockPrisma.purchase.create.mockResolvedValue({ ...purchaseFixture });
      mockPrisma.ingredient.update.mockResolvedValue({ ...existingIngredient, stock: 15 });

      await service.createPurchase(
        'ing-1',
        {
          supplierId: 'sup-1',
          quantity: 5,
          totalValue: 2.5,
          purchasedAt: '2026-01-01T12:00:00Z',
        },
        'user-1',
        'rest-1',
      );

      expect(mockPrisma.ingredient.update).toHaveBeenCalledWith({
        where: { id: 'ing-1' },
        data: { stock: { increment: 5 } },
      });
      expect(mockPrisma.ingredientPriceHistory.create).not.toHaveBeenCalled();
      expect(mockEventEmitter.emit).not.toHaveBeenCalled();
    });

    it('recusa compra de fornecedor de outro restaurante (NotFoundException)', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(existingIngredient);
      mockPrisma.supplier.findFirst.mockResolvedValue(null);

      await expect(
        service.createPurchase('ing-1', { supplierId: 'sup-x', quantity: 10, totalValue: 5 }, 'user-1', 'rest-1'),
      ).rejects.toThrow(NotFoundException);
      expect(mockPrisma.purchase.create).not.toHaveBeenCalled();
    });

    it('recusa quantidade ou valor total <= 0 (BadRequestException) sem alterar estoque', async () => {
      await expect(
        service.createPurchase('ing-1', { supplierId: 'sup-1', quantity: 0, totalValue: 5 }, 'user-1', 'rest-1'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.createPurchase('ing-1', { supplierId: 'sup-1', quantity: 10, totalValue: 0 }, 'user-1', 'rest-1'),
      ).rejects.toThrow(BadRequestException);
      expect(mockPrisma.ingredient.findFirst).not.toHaveBeenCalled();
      expect(mockPrisma.ingredient.update).not.toHaveBeenCalled();
    });

    it('lança NotFoundException ao comprar ingrediente de outro restaurante', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(null);

      await expect(
        service.createPurchase('ing-1', { supplierId: 'sup-1', quantity: 10, totalValue: 5 }, 'user-1', 'rest-1'),
      ).rejects.toThrow(NotFoundException);
      expect(mockPrisma.purchase.create).not.toHaveBeenCalled();
    });
  });

  describe('findPurchases', () => {
    it('escopa por restaurante e ordena por purchasedAt desc', async () => {
      const from = new Date('2026-01-01T00:00:00.000Z');
      const to = new Date('2026-12-31T00:00:00.000Z');
      mockPrisma.purchase.findMany.mockResolvedValue([purchaseFixture]);

      const result = await service.findPurchases('ing-1', 'rest-1', { from, to });

      expect(mockPrisma.purchase.findMany).toHaveBeenCalledWith({
        where: { ingredientId: 'ing-1', restaurantId: 'rest-1', purchasedAt: { gte: from, lte: to } },
        include: { supplier: true },
        orderBy: { purchasedAt: 'desc' },
      });
      expect(result).toEqual([purchaseFixture]);
    });

    it('omite o filtro purchasedAt quando range vazio', async () => {
      mockPrisma.purchase.findMany.mockResolvedValue([]);

      await service.findPurchases('ing-1', 'rest-1', {});

      expect(mockPrisma.purchase.findMany).toHaveBeenCalledWith({
        where: { ingredientId: 'ing-1', restaurantId: 'rest-1' },
        include: { supplier: true },
        orderBy: { purchasedAt: 'desc' },
      });
    });
  });

  describe('removePurchase', () => {
    it('estorna estoque ao excluir compra', async () => {
      mockPrisma.purchase.findFirst.mockResolvedValue({ ...purchaseFixture, quantity: 5 });
      mockPrisma.ingredient.findFirst.mockResolvedValue({ ...existingIngredient, stock: 10 });
      mockPrisma.purchase.delete.mockResolvedValue(purchaseFixture);
      mockPrisma.ingredient.update.mockResolvedValue({ ...existingIngredient, stock: 5 });

      mockPrisma.ingredientPriceHistory.create.mockResolvedValue({});

      await service.removePurchase('ing-1', 'pur-1', 'rest-1');

      expect(mockPrisma.purchase.delete).toHaveBeenCalledWith({ where: { id: 'pur-1' } });
      expect(mockPrisma.ingredient.update).toHaveBeenCalledWith({
        where: { id: 'ing-1' },
        data: { stock: { decrement: 5 }, costPrice: 0.5, supplierId: 'sup-1' },
      });
    });

    it('recalcula custo e fornecedor a partir da compra mais recente restante', async () => {
      mockPrisma.purchase.findFirst
        .mockResolvedValueOnce({ ...purchaseFixture, quantity: 5 })
        .mockResolvedValueOnce({
          ...purchaseFixture,
          id: 'pur-0',
          unitPrice: 1.2,
          supplierId: 'sup-2',
          purchasedAt: new Date('2025-12-01'),
        });
      mockPrisma.ingredient.findFirst.mockResolvedValue({
        ...existingIngredient,
        stock: 10,
        costPrice: 0.5,
        supplierId: 'sup-1',
      });
      mockPrisma.purchase.delete.mockResolvedValue(purchaseFixture);
      mockPrisma.ingredient.update.mockResolvedValue({ ...existingIngredient, stock: 5 });
      mockPrisma.ingredientPriceHistory.create.mockResolvedValue({});

      await service.removePurchase('ing-1', 'pur-1', 'rest-1');

      expect(mockPrisma.ingredient.update).toHaveBeenCalledWith({
        where: { id: 'ing-1' },
        data: { stock: { decrement: 5 }, costPrice: 1.2, supplierId: 'sup-2' },
      });
      expect(mockPrisma.ingredientPriceHistory.create).toHaveBeenCalledWith({
        data: { ingredientId: 'ing-1', price: 1.2, changedBy: 'user-1', supplierId: 'sup-2' },
      });
      expect(mockEventEmitter.emit).toHaveBeenCalledWith('ingredient.price_updated', {
        ingredientId: 'ing-1',
        newCostPrice: 1.2,
      });
    });

    it('zera custo e fornecedor ao excluir a última compra', async () => {
      mockPrisma.purchase.findFirst
        .mockResolvedValueOnce({ ...purchaseFixture, quantity: 5 })
        .mockResolvedValueOnce(null);
      mockPrisma.ingredient.findFirst.mockResolvedValue({
        ...existingIngredient,
        stock: 10,
        costPrice: 0.5,
        supplierId: 'sup-1',
      });
      mockPrisma.purchase.delete.mockResolvedValue(purchaseFixture);
      mockPrisma.ingredient.update.mockResolvedValue({ ...existingIngredient, stock: 5 });
      mockPrisma.ingredientPriceHistory.create.mockResolvedValue({});

      await service.removePurchase('ing-1', 'pur-1', 'rest-1');

      expect(mockPrisma.ingredient.update).toHaveBeenCalledWith({
        where: { id: 'ing-1' },
        data: { stock: { decrement: 5 }, costPrice: 0, supplierId: null },
      });
      expect(mockPrisma.ingredientPriceHistory.create).toHaveBeenCalledWith({
        data: { ingredientId: 'ing-1', price: 0, changedBy: 'user-1', supplierId: null },
      });
    });

    it('recusa estorno que deixaria o estoque negativo (ConflictException) e não exclui', async () => {
      mockPrisma.purchase.findFirst.mockResolvedValue({ ...purchaseFixture, quantity: 5 });
      mockPrisma.ingredient.findFirst.mockResolvedValue({ ...existingIngredient, stock: 3 });

      await expect(service.removePurchase('ing-1', 'pur-1', 'rest-1')).rejects.toThrow(ConflictException);
      expect(mockPrisma.purchase.delete).not.toHaveBeenCalled();
    });

    it('lança NotFoundException ao estornar compra de outro restaurante', async () => {
      mockPrisma.purchase.findFirst.mockResolvedValue(null);

      await expect(service.removePurchase('ing-1', 'pur-1', 'rest-1')).rejects.toThrow(NotFoundException);
      expect(mockPrisma.purchase.delete).not.toHaveBeenCalled();
    });
  });
});
