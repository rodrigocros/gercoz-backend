import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ProductsService } from './products.service';
import { PrismaService } from '../common/prisma.service';

const mockPrisma = {
  product: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    findUniqueOrThrow: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  recipeItem: { deleteMany: jest.fn() },
  $transaction: jest.fn(),
};

describe('ProductsService', () => {
  let service: ProductsService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<ProductsService>(ProductsService);
  });

  describe('computeCost', () => {
    it('sums quantity * costPrice for all recipe items', async () => {
      mockPrisma.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        recipeItems: [
          { quantity: 0.5, ingredient: { costPrice: 10 } },
          { quantity: 2, ingredient: { costPrice: 3 } },
        ],
      });
      const cost = await service.computeCost('prod-1', 'rest-1');
      expect(cost).toBe(11);
    });

    it('returns 0 when there are no recipe items', async () => {
      mockPrisma.product.findFirst.mockResolvedValue({ id: 'prod-2', recipeItems: [] });
      const cost = await service.computeCost('prod-2', 'rest-1');
      expect(cost).toBe(0);
    });

    it('calcula custo quando quantity e costPrice são Decimal', async () => {
      mockPrisma.product.findFirst.mockResolvedValue({
        id: 'p1',
        recipeItems: [
          { quantity: new Prisma.Decimal('0.5'), ingredient: { costPrice: new Prisma.Decimal('10') } },
          { quantity: new Prisma.Decimal('2'), ingredient: { costPrice: new Prisma.Decimal('3') } },
        ],
      });
      await expect(service.computeCost('p1', 'rest-1')).resolves.toBe(11);
    });
  });

  describe('create', () => {
    it('creates product with recipe items in a transaction', async () => {
      const dto = {
        name: 'Pizza Margherita', salePrice: 45.0,
        recipeItems: [{ ingredientId: 'ing-1', quantity: 0.4, unit: 'KG' }],
      };
      const createdProduct = { id: 'prod-new', ...dto, isActive: false };
      const create = jest.fn().mockResolvedValue(createdProduct);
      mockPrisma.$transaction.mockImplementation(async (fn: any) =>
        fn({ product: { create } })
      );
      const result = await service.create(dto as any, 'rest-1');
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ isActive: false, restaurantId: 'rest-1' }),
        }),
      );
      expect(result).toEqual(createdProduct);
    });
  });

  describe('findAll', () => {
    it('computes margin, marginPct and roi for each product', async () => {
      mockPrisma.product.findMany.mockResolvedValue([{
        id: 'p1', name: 'X-Burguer', salePrice: 18,
        category: { name: 'Lanches' },
        recipeItems: [
          { quantity: 1, ingredient: { costPrice: 1.5 } },
          { quantity: 0.1, ingredient: { costPrice: 35 } },
        ],
      }]);
      const result = await service.findAll('rest-1');
      expect(result[0].costPrice).toBeCloseTo(5);
      expect(result[0].margin).toBeCloseTo(13);
      expect(result[0].marginPct).toBeCloseTo(72.22, 1);
      expect(result[0].roi).toBeCloseTo(260);
    });

    it('passes restaurantId to prisma where clause e inclui rascunhos', async () => {
      mockPrisma.product.findMany.mockResolvedValue([]);
      await service.findAll('rest-1');
      expect(mockPrisma.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { archivedAt: null, restaurantId: 'rest-1' },
        }),
      );
    });

    it('converte unidade do item antes de calcular o custo', async () => {
      mockPrisma.product.findMany.mockResolvedValue([{
        id: 'p2', name: 'Bolo', salePrice: 50, isActive: true,
        category: { name: 'Doces' },
        recipeItems: [
          { quantity: 500, unit: 'G', ingredient: { costPrice: 20, unit: 'KG' } },
        ],
      }]);
      const result = await service.findAll('rest-1');
      expect(result[0].costPrice).toBe(10);
      expect(result[0].isActive).toBe(true);
    });
  });

  describe('findOne', () => {
    it('não encontra produto de outro restaurante', async () => {
      mockPrisma.product.findFirst.mockResolvedValue(null);
      await expect(service.findOne('p1', 'rest-2')).rejects.toBeInstanceOf(NotFoundException);
      expect(mockPrisma.product.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'p1', restaurantId: 'rest-2' }),
        }),
      );
    });
  });

  describe('update', () => {
    it('deletes and recreates recipe items when recipeItems is provided', async () => {
      const dto = { name: 'Updated', recipeItems: [{ ingredientId: 'ing-1', quantity: 1, unit: 'UN' }] };
      mockPrisma.product.findFirst.mockResolvedValue({ id: 'prod-1' });
      mockPrisma.$transaction.mockImplementation(async (fn: any) =>
        fn({
          recipeItem: { deleteMany: jest.fn() },
          product: { update: jest.fn().mockResolvedValue({ id: 'prod-1', ...dto }) },
        })
      );
      const result = await service.update('prod-1', dto as any, 'rest-1');
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(result.name).toBe('Updated');
    });
  });

  describe('remove', () => {
    it('soft deletes product by setting isActive=false', async () => {
      mockPrisma.product.findFirst.mockResolvedValue({ id: 'prod-1' });
      mockPrisma.product.update.mockResolvedValue({ id: 'prod-1', isActive: false });
      await service.remove('prod-1', 'rest-1');
      expect(mockPrisma.product.update).toHaveBeenCalledWith({
        where: { id: 'prod-1' },
        data: { isActive: false },
      });
    });

    it('throws NotFoundException when product not found in restaurant', async () => {
      mockPrisma.product.findFirst.mockResolvedValue(null);
      await expect(service.remove('prod-x', 'rest-1')).rejects.toThrow(NotFoundException);
      expect(mockPrisma.product.update).not.toHaveBeenCalled();
    });
  });
});
