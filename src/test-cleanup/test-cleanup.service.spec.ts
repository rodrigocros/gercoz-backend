import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { TestCleanupService } from './test-cleanup.service';

describe('TestCleanupService', () => {
  const tx = {
    supplier: { findMany: jest.fn(), updateMany: jest.fn() },
    ingredient: { findMany: jest.fn(), updateMany: jest.fn() },
    yieldCatalogFactor: { findMany: jest.fn(), updateMany: jest.fn() },
    technicalSheet: { findMany: jest.fn(), updateMany: jest.fn() },
    productionOrder: { findMany: jest.fn(), updateMany: jest.fn() },
    product: { findMany: jest.fn(), updateMany: jest.fn() },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn((cb: (client: any) => unknown) => cb(tx)),
  };
  const prisma = tx as unknown as PrismaService;
  const service = new TestCleanupService(prisma);

  beforeEach(() => {
    jest.clearAllMocks();
    for (const model of [
      'supplier',
      'ingredient',
      'yieldCatalogFactor',
      'technicalSheet',
      'productionOrder',
      'product',
    ] as const) {
      (tx[model].findMany as jest.Mock).mockResolvedValue([]);
      (tx[model].updateMany as jest.Mock).mockResolvedValue({ count: 1 });
    }
    tx.auditLog.create.mockResolvedValue({ id: 'audit-1' });
  });

  it('exige prefixo começando por TESTE', async () => {
    await expect(service.preview('PRODUTO', 'rest-1')).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.archive('', 'user-1', 'rest-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('devolve prévia com contagens por tipo', async () => {
    tx.supplier.findMany.mockResolvedValue([
      { id: 's1', name: 'TESTE_X Fornecedor' },
    ]);
    tx.product.findMany.mockResolvedValue([
      { id: 'p1', name: 'TESTE_X Produto' },
      { id: 'p2', name: 'TESTE_X Bebida' },
    ]);

    const result = await service.preview('  TESTE_X  ', 'rest-1');

    expect(result.prefix).toBe('TESTE_X');
    expect(result.counts).toMatchObject({
      suppliers: 1,
      products: 2,
      ingredients: 0,
    });
    expect(result.samples.suppliers).toEqual(['TESTE_X Fornecedor']);
    expect(tx.supplier.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          restaurantId: 'rest-1',
          archivedAt: null,
          name: { startsWith: 'TESTE_X', mode: 'insensitive' },
        }),
      }),
    );
  });

  it('arquiva em lote via archivedAt, registra auditoria e não apaga histórico', async () => {
    const result = await service.archive('TESTE_X', 'user-1', 'rest-1');

    expect(result.counts.products).toBe(1);
    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: {
        restaurantId: 'rest-1',
        archivedAt: null,
        name: { startsWith: 'TESTE_X', mode: 'insensitive' },
      },
      data: { archivedAt: expect.any(Date), isActive: false },
    });
    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith({
      where: {
        restaurantId: 'rest-1',
        archivedAt: null,
        code: { startsWith: 'TESTE_X', mode: 'insensitive' },
      },
      data: { archivedAt: expect.any(Date) },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        entity: 'TestCleanup',
        entityId: 'TESTE_X',
        action: 'ARCHIVE',
        userId: 'user-1',
      }),
    });
  });
});
