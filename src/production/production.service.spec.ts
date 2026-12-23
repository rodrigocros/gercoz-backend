import { Test } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  ControlType,
  LeftoverPolicy,
  Prisma,
  ProductionStatus,
  RevisionStatus,
  StockMovementType,
  Unit,
} from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { TechnicalSheetsService } from '../technical-sheets/technical-sheets.service';
import { StockService } from '../stock/stock.service';
import { ProductionService } from './production.service';

const revisionFixture = {
  id: 'rev-1',
  packagingCost: new Prisma.Decimal('5'),
  otherCosts: new Prisma.Decimal('2'),
  sheetId: 'sheet-1',
  revisionNumber: 1,
  status: RevisionStatus.APPROVED,
  supersededAt: null,
  yieldWeight: new Prisma.Decimal('3.6'),
  yieldUnit: Unit.KG,
  yieldMode: 'FORMULATION',
  standardPortion: new Prisma.Decimal('150'),
  portionUnit: Unit.G,
  plannedPortions: 24,
  leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
  approvedAt: new Date('2026-12-01T10:00:00Z'),
  sheet: { id: 'sheet-1', code: 'PROT-001', name: 'Peito de frango' },
};

const orderFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 'order-1',
  restaurantId: 'rest-1',
  code: 'LOTE-1',
  status: ProductionStatus.PLANNED,
  sheetRevisionId: 'rev-1',
  plannedWeight: new Prisma.Decimal('3.6'),
  plannedPortions: 24,
  actualWeight: null,
  actualPortions: null,
  rejectedPortions: null,
  leftoverWeight: null,
  leftoverDestination: null,
  packagingCost: null,
  otherCosts: null,
  equipment: null,
  program: null,
  gn: null,
  batches: null,
  shift: null,
  team: null,
  startAt: null,
  endAt: null,
  notes: null,
  version: 1,
  createdBy: 'user-1',
  closedBy: null,
  closedAt: null,
  createdAt: new Date('2026-12-12T10:00:00Z'),
  updatedAt: new Date('2026-12-12T10:00:00Z'),
  sheetRevision: revisionFixture,
  consumptions: [],
  controls: [],
  deviations: [],
  ...overrides,
});

const mockPrisma = {
  productionOrder: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
  },
  technicalSheetRevision: { findFirst: jest.fn() },
};

const mockTechnicalSheets = {
  calculateRevisionTotals: jest.fn(),
};

const mockStock = {
  debit: jest.fn(),
  credit: jest.fn(),
};

const totalsFixture = (overrides: Record<string, unknown> = {}) => ({
  targetUseful: 3.6,
  usefulWeight: 3.6,
  scale: 1,
  yieldMode: 'FORMULATION',
  yieldWeight: 3.6,
  yieldUnit: Unit.KG,
  standardPortion: 150,
  portionUnit: Unit.G,
  plannedPortions: 24,
  leftover: 0,
  leftoverValue: 0,
  costTotal: 200,
  costComplete: true,
  costPerKgUseful: 200 / 3.6,
  costAssignedToPortions: 200,
  costPerPortion: 200 / 24,
  packagingCost: 5,
  otherCosts: 2,
  purchaseNeeds: [],
  missingPrices: [],
  items: [],
  ...overrides,
});

describe('ProductionService — criação e leitura', () => {
  let service: ProductionService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProductionService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: TechnicalSheetsService, useValue: mockTechnicalSheets },
        { provide: StockService, useValue: mockStock },
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('cria lote herdando rendimento, porções e custos escalados da revisão', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
      revisionFixture,
    );
    mockTechnicalSheets.calculateRevisionTotals.mockResolvedValue(
      totalsFixture(),
    );
    mockPrisma.productionOrder.create.mockResolvedValue(orderFixture());

    const result = await service.create(
      { code: 'LOTE-1', sheetRevisionId: 'rev-1' },
      'user-1',
      'rest-1',
    );

    expect(mockTechnicalSheets.calculateRevisionTotals).toHaveBeenCalledWith(
      'rev-1',
      'rest-1',
      undefined,
    );
    expect(mockPrisma.productionOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          restaurantId: 'rest-1',
          code: 'LOTE-1',
          sheetRevisionId: 'rev-1',
          status: ProductionStatus.PLANNED,
          plannedWeight: 3.6,
          plannedPortions: 24,
          packagingCost: 5,
          otherCosts: 2,
          createdBy: 'user-1',
        }),
      }),
    );
    expect(result.status).toBe(ProductionStatus.PLANNED);
    expect(result.plannedWeight).toBe(3.6);
  });

  it('cria lote por porções usando a prévia escalada e herda custos escalados', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
      revisionFixture,
    );
    mockTechnicalSheets.calculateRevisionTotals.mockResolvedValue(
      totalsFixture({
        targetUseful: 4.5,
        plannedPortions: 30,
        scale: 1.25,
        packagingCost: 6.25,
        otherCosts: 2.5,
      }),
    );
    mockPrisma.productionOrder.create.mockResolvedValue(
      orderFixture({
        plannedWeight: new Prisma.Decimal('4.5'),
        plannedPortions: 30,
        packagingCost: new Prisma.Decimal('6.25'),
        otherCosts: new Prisma.Decimal('2.5'),
      }),
    );

    const result = await service.create(
      {
        code: 'LOTE-1',
        sheetRevisionId: 'rev-1',
        plannedPortions: 30,
      },
      'user-1',
      'rest-1',
    );

    expect(mockTechnicalSheets.calculateRevisionTotals).toHaveBeenCalledWith(
      'rev-1',
      'rest-1',
      { plannedPortions: 30 },
    );
    expect(mockPrisma.productionOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          plannedWeight: 4.5,
          plannedPortions: 30,
          packagingCost: 6.25,
          otherCosts: 2.5,
        }),
      }),
    );
    expect(result.plannedPortions).toBe(30);
  });

  it('cria lote por peso usando porções e custos calculados na prévia', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
      revisionFixture,
    );
    mockTechnicalSheets.calculateRevisionTotals.mockResolvedValue(
      totalsFixture({
        targetUseful: 5,
        plannedPortions: 33,
        scale: 5 / 3.6,
        packagingCost: 5 * (5 / 3.6),
        otherCosts: 2 * (5 / 3.6),
      }),
    );
    mockPrisma.productionOrder.create.mockResolvedValue(
      orderFixture({
        plannedWeight: new Prisma.Decimal('5'),
        plannedPortions: 33,
      }),
    );

    await service.create(
      {
        code: 'LOTE-1',
        sheetRevisionId: 'rev-1',
        plannedWeight: 5,
      },
      'user-1',
      'rest-1',
    );

    expect(mockTechnicalSheets.calculateRevisionTotals).toHaveBeenCalledWith(
      'rev-1',
      'rest-1',
      { plannedWeight: 5 },
    );
    expect(mockPrisma.productionOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          plannedWeight: 5,
          plannedPortions: 33,
        }),
      }),
    );
  });

  it('respeita overrides de embalagem e outros custos no DTO', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
      revisionFixture,
    );
    mockTechnicalSheets.calculateRevisionTotals.mockResolvedValue(
      totalsFixture({ scale: 1.25 }),
    );
    mockPrisma.productionOrder.create.mockResolvedValue(orderFixture());

    await service.create(
      {
        code: 'LOTE-1',
        sheetRevisionId: 'rev-1',
        packagingCost: 9,
        otherCosts: 0,
      },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.productionOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ packagingCost: 9, otherCosts: 0 }),
      }),
    );
  });

  it('recusa criar lote com peso e porções juntos', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);

    await expect(
      service.create(
        {
          code: 'LOTE-1',
          sheetRevisionId: 'rev-1',
          plannedWeight: 5,
          plannedPortions: 30,
        },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(mockTechnicalSheets.calculateRevisionTotals).not.toHaveBeenCalled();
    expect(mockPrisma.productionOrder.create).not.toHaveBeenCalled();
  });

  it('devolve o lote existente sem duplicar o código', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(orderFixture());

    const result = await service.create(
      { code: 'LOTE-1', sheetRevisionId: 'rev-1' },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.productionOrder.create).not.toHaveBeenCalled();
    expect(mockPrisma.technicalSheetRevision.findFirst).not.toHaveBeenCalled();
    expect(result.id).toBe('order-1');
  });

  it('recusa revisão em rascunho', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
      ...revisionFixture,
      status: RevisionStatus.DRAFT,
    });

    await expect(
      service.create(
        { code: 'LOTE-1', sheetRevisionId: 'rev-1' },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('recusa revisão supersedida', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
      ...revisionFixture,
      supersededAt: new Date(),
    });

    await expect(
      service.create(
        { code: 'LOTE-1', sheetRevisionId: 'rev-1' },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('não encontra revisão de outro restaurante', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(null);

    await expect(
      service.create(
        { code: 'LOTE-1', sheetRevisionId: 'rev-x' },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('lista com filtros e escopo do restaurante', async () => {
    const from = new Date('2026-12-01T00:00:00Z');
    const to = new Date('2026-12-31T23:59:59Z');
    mockPrisma.productionOrder.findMany.mockResolvedValue([orderFixture()]);

    const result = await service.findAll(
      { status: ProductionStatus.PLANNED, from, to },
      'rest-1',
    );

    expect(mockPrisma.productionOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          restaurantId: 'rest-1',
          archivedAt: null,
          status: ProductionStatus.PLANNED,
          createdAt: { gte: from, lte: to },
        },
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(result[0].summary.adherence).toBeNull();
  });

  it('detalhe calcula resumo e não vaza lote de outro restaurante', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(
      orderFixture({
        actualWeight: new Prisma.Decimal('3300'),
        actualPortions: 22,
      }),
    );

    const detail = await service.findOne('order-1', 'rest-1');
    expect(detail.summary.adherence).toBeCloseTo(22 / 24, 10);
    expect(detail.summary.deviationPortions).toBe(-2);

    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    await expect(service.findOne('order-1', 'rest-2')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('exporta o lote e não vaza outro restaurante', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(orderFixture());
    const csv = await service.exportCsv('order-1', 'rest-1');
    expect(csv).toContain('LOTE-1');

    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    await expect(service.exportCsv('order-1', 'rest-2')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('repassa includeDeviations para a exportação CSV', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(orderFixture());
    const spy = jest.spyOn(service, 'findOne');

    await service.exportCsv('order-1', 'rest-1');
    expect(spy).toHaveBeenLastCalledWith('order-1', 'rest-1', true);

    await service.exportCsv('order-1', 'rest-1', false);
    expect(spy).toHaveBeenLastCalledWith('order-1', 'rest-1', false);

    spy.mockRestore();
  });

  it('inclui os desvios do lote para ADMIN/CHEF', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue({
      ...orderFixture(),
      deviations: [
        {
          id: 'dev-1',
          code: 'DV-2026-0001',
          status: 'OPEN',
          severity: 'HIGH',
          requirement: 'Temperatura',
          openedAt: new Date('2026-12-14T10:00:00Z'),
        },
      ],
    });
    const result = await service.findOne('order-1', 'rest-1');
    expect(result.deviations).toEqual([
      expect.objectContaining({ id: 'dev-1', code: 'DV-2026-0001' }),
    ]);
  });

  it('omite os desvios quando includeDeviations é false', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue({
      ...orderFixture(),
      deviations: [],
    });
    const result = await service.findOne('order-1', 'rest-1', false);
    expect(result).not.toHaveProperty('deviations');
  });
});

describe('ProductionService — ciclo', () => {
  let service: ProductionService;
  const tx = {
    productionOrder: {
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProductionService,
        {
          provide: PrismaService,
          useValue: {
            ...mockPrisma,
            $transaction: jest.fn((callback) => callback(tx)),
          },
        },
        { provide: TechnicalSheetsService, useValue: mockTechnicalSheets },
        { provide: StockService, useValue: mockStock },
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('atualiza lote planejado e deriva peso da meta em porções', async () => {
    mockTechnicalSheets.calculateRevisionTotals.mockResolvedValue(
      totalsFixture({
        targetUseful: 4.5,
        plannedPortions: 30,
        scale: 1.25,
      }),
    );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });
    tx.productionOrder.findFirst
      .mockResolvedValueOnce(orderFixture({ version: 1 }))
      .mockResolvedValueOnce(orderFixture({ version: 2, plannedPortions: 30 }));

    const result = await service.update(
      'order-1',
      { version: 1, plannedPortions: 30 },
      'rest-1',
    );

    expect(mockTechnicalSheets.calculateRevisionTotals).toHaveBeenCalledWith(
      'rev-1',
      'rest-1',
      { plannedPortions: 30 },
    );
    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        restaurantId: 'rest-1',
        status: ProductionStatus.PLANNED,
        version: 1,
      },
      data: {
        plannedWeight: 4.5,
        plannedPortions: 30,
        version: { increment: 1 },
      },
    });
    expect(result.version).toBe(2);
  });

  it('reescala embalagem e outros custos do lote pela razão de escala', async () => {
    mockTechnicalSheets.calculateRevisionTotals.mockResolvedValue(
      totalsFixture({
        targetUseful: 4.5,
        plannedPortions: 30,
        scale: 1.25,
      }),
    );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });
    tx.productionOrder.findFirst
      .mockResolvedValueOnce(
        orderFixture({
          version: 1,
          packagingCost: new Prisma.Decimal('10'),
          otherCosts: new Prisma.Decimal('4'),
        }),
      )
      .mockResolvedValueOnce(
        orderFixture({
          version: 2,
          packagingCost: new Prisma.Decimal('10'),
          otherCosts: new Prisma.Decimal('4'),
        }),
      );

    await service.update(
      'order-1',
      { version: 1, plannedPortions: 30 },
      'rest-1',
    );

    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          plannedWeight: 4.5,
          plannedPortions: 30,
          packagingCost: 12.5,
          otherCosts: 5,
        }),
      }),
    );
  });

  it('aceita override manual de embalagem ao replanejar', async () => {
    mockTechnicalSheets.calculateRevisionTotals.mockResolvedValue(
      totalsFixture({ targetUseful: 4.5, plannedPortions: 30, scale: 1.25 }),
    );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });
    tx.productionOrder.findFirst
      .mockResolvedValueOnce(
        orderFixture({
          version: 1,
          packagingCost: new Prisma.Decimal('10'),
          otherCosts: new Prisma.Decimal('4'),
        }),
      )
      .mockResolvedValueOnce(
        orderFixture({
          version: 2,
          packagingCost: new Prisma.Decimal('10'),
          otherCosts: new Prisma.Decimal('4'),
        }),
      );

    await service.update(
      'order-1',
      { version: 1, plannedPortions: 30, packagingCost: 9 },
      'rest-1',
    );

    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          packagingCost: 9,
          otherCosts: 5,
        }),
      }),
    );
  });

  it('replaneja por peso usando as porções derivadas na prévia', async () => {
    mockTechnicalSheets.calculateRevisionTotals.mockResolvedValue(
      totalsFixture({
        targetUseful: 5,
        plannedPortions: 33,
        scale: 5 / 3.6,
      }),
    );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });
    tx.productionOrder.findFirst
      .mockResolvedValueOnce(orderFixture({ version: 1 }))
      .mockResolvedValueOnce(orderFixture({ version: 2 }));

    await service.update('order-1', { version: 1, plannedWeight: 5 }, 'rest-1');

    expect(mockTechnicalSheets.calculateRevisionTotals).toHaveBeenCalledWith(
      'rev-1',
      'rest-1',
      { plannedWeight: 5 },
    );
    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          plannedWeight: 5,
          plannedPortions: 33,
        }),
      }),
    );
  });

  it('aceita peso e porções consistentes com a porção padrão', async () => {
    mockTechnicalSheets.calculateRevisionTotals.mockResolvedValue(
      totalsFixture({ targetUseful: 4.5, scale: 1.25 }),
    );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });
    tx.productionOrder.findFirst
      .mockResolvedValueOnce(orderFixture({ version: 1 }))
      .mockResolvedValueOnce(orderFixture({ version: 2 }));

    await service.update(
      'order-1',
      { version: 1, plannedWeight: 4.5, plannedPortions: 30 },
      'rest-1',
    );

    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          plannedWeight: 4.5,
          plannedPortions: 30,
        }),
      }),
    );
  });

  it('recusa peso e porções inconsistentes com a porção padrão', async () => {
    mockTechnicalSheets.calculateRevisionTotals.mockResolvedValue(
      totalsFixture({ targetUseful: 5, scale: 5 / 3.6 }),
    );
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ version: 1 }),
    );

    await expect(
      service.update(
        'order-1',
        { version: 1, plannedWeight: 5, plannedPortions: 30 },
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(tx.productionOrder.updateMany).not.toHaveBeenCalled();
  });

  it('recusa versão divergente com 409', async () => {
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ version: 2 }),
    );

    await expect(
      service.update('order-1', { version: 1, plannedPortions: 30 }, 'rest-1'),
    ).rejects.toThrow(ConflictException);

    expect(mockTechnicalSheets.calculateRevisionTotals).not.toHaveBeenCalled();
  });

  it('não encontra lote de outro restaurante no update', async () => {
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });
    tx.productionOrder.findFirst.mockResolvedValue(null);

    await expect(
      service.update('order-1', { version: 1, plannedPortions: 30 }, 'rest-2'),
    ).rejects.toThrow(NotFoundException);
  });

  it('inicia lote planejado e incrementa a versão', async () => {
    tx.productionOrder.findFirst
      .mockResolvedValueOnce({ id: 'order-1', startAt: null })
      .mockResolvedValueOnce(
        orderFixture({
          status: ProductionStatus.IN_PROGRESS,
          version: 2,
        }),
      );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.start('order-1', 'rest-1');

    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        restaurantId: 'rest-1',
        status: ProductionStatus.PLANNED,
      },
      data: {
        status: ProductionStatus.IN_PROGRESS,
        startAt: expect.any(Date),
        version: { increment: 1 },
      },
    });
    expect(result.status).toBe(ProductionStatus.IN_PROGRESS);
  });

  it('recusa iniciar lote que não está planejado', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      startAt: null,
    });
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.start('order-1', 'rest-1')).rejects.toThrow(
      ConflictException,
    );
  });

  it('cancela lote planejado ou em andamento', async () => {
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.CANCELLED, version: 2 }),
    );

    const result = await service.cancel('order-1', 'user-1', 'rest-1');

    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        restaurantId: 'rest-1',
        status: {
          in: [ProductionStatus.PLANNED, ProductionStatus.IN_PROGRESS],
        },
      },
      data: {
        status: ProductionStatus.CANCELLED,
        version: { increment: 1 },
      },
    });
    expect(result.status).toBe(ProductionStatus.CANCELLED);
    expect(mockStock.credit).not.toHaveBeenCalled();
  });

  it('cancela lote em andamento e estorna os consumos registrados', async () => {
    tx.productionOrder.findFirst
      .mockResolvedValueOnce({
        id: 'order-1',
        status: ProductionStatus.IN_PROGRESS,
        sheetRevisionId: 'rev-1',
        consumptions: [
          {
            id: 'cons-1',
            ingredientId: 'ing-1',
            quantity: new Prisma.Decimal('500'),
            unit: Unit.G,
            unitPrice: new Prisma.Decimal('2.5'),
            ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
          },
          {
            id: 'cons-2',
            ingredientId: 'ing-2',
            quantity: new Prisma.Decimal('1'),
            unit: Unit.KG,
            unitPrice: null,
            ingredient: { id: 'ing-2', name: 'Sal', unit: Unit.KG },
          },
        ],
      })
      .mockResolvedValueOnce(
        orderFixture({ status: ProductionStatus.CANCELLED, version: 2 }),
      );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });

    await service.cancel('order-1', 'user-1', 'rest-1');

    expect(mockStock.credit).toHaveBeenCalledTimes(2);
    expect(mockStock.credit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        quantity: 0.5,
        type: StockMovementType.CONSUMPTION_REVERSAL,
        unitCost: 2.5,
        productionOrderId: 'order-1',
        productionConsumptionId: 'cons-1',
        sheetRevisionId: 'rev-1',
        createdBy: 'user-1',
      }),
    );
    expect(mockStock.credit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        ingredientId: 'ing-2',
        quantity: 1,
        type: StockMovementType.CONSUMPTION_REVERSAL,
        unitCost: null,
        createdBy: 'user-1',
      }),
    );
  });

  it('recusa cancelar lote fechado', async () => {
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.CLOSED }),
    );

    await expect(service.cancel('order-1', 'user-1', 'rest-1')).rejects.toThrow(
      ConflictException,
    );
  });
});

const ingredientFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 'ing-1',
  restaurantId: 'rest-1',
  name: 'Farinha',
  unit: Unit.KG,
  costPrice: new Prisma.Decimal('2.5'),
  createdAt: new Date('2026-01-01T00:00:00Z'),
  priceHistory: [{ changedAt: new Date('2026-11-01T00:00:00Z') }],
  ...overrides,
});

describe('ProductionService — consumos', () => {
  let service: ProductionService;
  const tx = {
    productionOrder: { findFirst: jest.fn() },
    ingredient: { findFirst: jest.fn() },
    productionConsumption: {
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProductionService,
        {
          provide: PrismaService,
          useValue: {
            ...mockPrisma,
            $transaction: jest.fn((callback) => callback(tx)),
          },
        },
        { provide: TechnicalSheetsService, useValue: mockTechnicalSheets },
        { provide: StockService, useValue: mockStock },
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('grava preço snapshot e converte a quantidade', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.ingredient.findFirst.mockResolvedValue(ingredientFixture());
    tx.productionConsumption.create.mockResolvedValue({
      id: 'cons-1',
      ingredientId: 'ing-1',
      quantity: new Prisma.Decimal('500'),
      unit: Unit.G,
      sourceLot: null,
      unitPrice: new Prisma.Decimal('2.5'),
      priceValidFrom: new Date('2026-11-01T00:00:00Z'),
      priceMissing: false,
      notes: null,
      ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
    });

    const result = await service.addConsumption(
      'order-1',
      { ingredientId: 'ing-1', quantity: 500, unit: Unit.G },
      'user-1',
      'rest-1',
    );

    expect(tx.productionConsumption.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          orderId: 'order-1',
          ingredientId: 'ing-1',
          quantity: 500,
          unit: Unit.G,
          sourceLot: null,
          notes: null,
          unitPrice: 2.5,
          priceValidFrom: new Date('2026-11-01T00:00:00Z'),
          priceMissing: false,
        },
      }),
    );
    expect(result.quantityInIngredientUnit).toBe(0.5);
    expect(result.lineCost).toBe(1.25);
  });

  it('debita estoque na unidade do insumo ao registrar o consumo', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
      sheetRevisionId: 'rev-1',
    });
    tx.ingredient.findFirst.mockResolvedValue(ingredientFixture());
    tx.productionConsumption.create.mockResolvedValue({
      id: 'cons-1',
      ingredientId: 'ing-1',
      quantity: new Prisma.Decimal('500'),
      unit: Unit.G,
      sourceLot: null,
      unitPrice: new Prisma.Decimal('2.5'),
      priceValidFrom: new Date('2026-11-01T00:00:00Z'),
      priceMissing: false,
      notes: null,
      ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
    });

    await service.addConsumption(
      'order-1',
      { ingredientId: 'ing-1', quantity: 500, unit: Unit.G },
      'user-1',
      'rest-1',
    );

    expect(mockStock.debit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        quantity: 0.5,
        type: StockMovementType.CONSUMPTION,
        unitCost: 2.5,
        productionOrderId: 'order-1',
        productionConsumptionId: 'cons-1',
        sheetRevisionId: 'rev-1',
        createdBy: 'user-1',
      }),
    );
    expect(
      tx.productionConsumption.create.mock.invocationCallOrder[0],
    ).toBeLessThan(mockStock.debit.mock.invocationCallOrder[0]);
  });

  it('bloqueia consumo quando o estoque é insuficiente', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
      sheetRevisionId: 'rev-1',
    });
    tx.ingredient.findFirst.mockResolvedValue(
      ingredientFixture({ stock: new Prisma.Decimal('0.2') }),
    );
    tx.productionConsumption.create.mockResolvedValue({
      id: 'cons-1',
      ingredientId: 'ing-1',
      quantity: new Prisma.Decimal('500'),
      unit: Unit.G,
      ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
    });
    mockStock.debit.mockRejectedValueOnce(
      new ConflictException('Estoque insuficiente para Farinha'),
    );

    await expect(
      service.addConsumption(
        'order-1',
        { ingredientId: 'ing-1', quantity: 500, unit: Unit.G },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
    expect(mockStock.debit).toHaveBeenCalled();
  });

  it('marca preço ausente como incompleto, sem virar zero', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.ingredient.findFirst.mockResolvedValue(
      ingredientFixture({ costPrice: null, priceHistory: [] }),
    );
    tx.productionConsumption.create.mockResolvedValue({
      id: 'cons-1',
      ingredientId: 'ing-1',
      quantity: new Prisma.Decimal('1'),
      unit: Unit.KG,
      sourceLot: null,
      unitPrice: null,
      priceValidFrom: new Date('2026-01-01T00:00:00Z'),
      priceMissing: true,
      notes: null,
      ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
    });

    const result = await service.addConsumption(
      'order-1',
      { ingredientId: 'ing-1', quantity: 1, unit: Unit.KG },
      'user-1',
      'rest-1',
    );

    expect(tx.productionConsumption.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          unitPrice: null,
          priceMissing: true,
          priceValidFrom: new Date('2026-01-01T00:00:00Z'),
        }),
      }),
    );
    expect(result.lineCost).toBeNull();
  });

  it('recusa unidade incompatível com 400', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.ingredient.findFirst.mockResolvedValue(ingredientFixture());

    await expect(
      service.addConsumption(
        'order-1',
        { ingredientId: 'ing-1', quantity: 1, unit: Unit.L },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('recusa consumo em lote que não está em andamento', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.CLOSED,
    });

    await expect(
      service.addConsumption(
        'order-1',
        { ingredientId: 'ing-1', quantity: 1, unit: Unit.KG },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('não encontra insumo de outro restaurante', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.ingredient.findFirst.mockResolvedValue(null);

    await expect(
      service.addConsumption(
        'order-1',
        { ingredientId: 'ing-x', quantity: 1, unit: Unit.KG },
        'user-1',
        'rest-2',
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('edita quantidade sem reprecificar o consumo', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.productionConsumption.findFirst.mockResolvedValue({
      id: 'cons-1',
      orderId: 'order-1',
      ingredientId: 'ing-1',
      quantity: new Prisma.Decimal('500'),
      unit: Unit.G,
      unitPrice: new Prisma.Decimal('2.5'),
      sourceLot: null,
      notes: null,
      ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
    });
    tx.productionConsumption.update.mockResolvedValue({
      id: 'cons-1',
      ingredientId: 'ing-1',
      quantity: new Prisma.Decimal('750'),
      unit: Unit.G,
      sourceLot: null,
      unitPrice: new Prisma.Decimal('2.5'),
      priceValidFrom: new Date('2026-11-01T00:00:00Z'),
      priceMissing: false,
      notes: null,
      ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
    });

    const result = await service.updateConsumption(
      'order-1',
      'cons-1',
      { quantity: 750 },
      'user-1',
      'rest-1',
    );

    expect(tx.productionConsumption.update).toHaveBeenCalledWith({
      where: { id: 'cons-1' },
      data: { quantity: 750 },
      include: { ingredient: { select: { id: true, name: true, unit: true } } },
    });
    expect(result.unitPrice).toBe(2.5);
    expect(result.lineCost).toBe(1.875);
    expect(mockStock.debit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        ingredientId: 'ing-1',
        quantity: 0.25,
        type: StockMovementType.CONSUMPTION,
        unitCost: 2.5,
        productionOrderId: 'order-1',
        productionConsumptionId: 'cons-1',
        createdBy: 'user-1',
      }),
    );
  });

  it('estorna a diferença ao reduzir a quantidade do consumo', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
      sheetRevisionId: 'rev-1',
    });
    tx.productionConsumption.findFirst.mockResolvedValue({
      id: 'cons-1',
      orderId: 'order-1',
      ingredientId: 'ing-1',
      quantity: new Prisma.Decimal('500'),
      unit: Unit.G,
      unitPrice: new Prisma.Decimal('2.5'),
      sourceLot: null,
      notes: null,
      ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
    });
    tx.productionConsumption.update.mockResolvedValue({
      id: 'cons-1',
      ingredientId: 'ing-1',
      quantity: new Prisma.Decimal('250'),
      unit: Unit.G,
      sourceLot: null,
      unitPrice: new Prisma.Decimal('2.5'),
      priceValidFrom: new Date('2026-11-01T00:00:00Z'),
      priceMissing: false,
      notes: null,
      ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
    });

    await service.updateConsumption(
      'order-1',
      'cons-1',
      { quantity: 250 },
      'user-1',
      'rest-1',
    );

    expect(mockStock.credit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        ingredientId: 'ing-1',
        quantity: 0.25,
        type: StockMovementType.CONSUMPTION_REVERSAL,
        unitCost: 2.5,
        productionOrderId: 'order-1',
        productionConsumptionId: 'cons-1',
        createdBy: 'user-1',
      }),
    );
    expect(mockStock.debit).not.toHaveBeenCalled();
  });

  it('recusa editar consumo de lote fechado', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.CLOSED,
    });

    await expect(
      service.updateConsumption(
        'order-1',
        'cons-1',
        { quantity: 750 },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
  });
});

describe('ProductionService — remoção de consumo', () => {
  let service: ProductionService;
  const tx = {
    productionOrder: { findFirst: jest.fn() },
    productionConsumption: { findFirst: jest.fn(), deleteMany: jest.fn() },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProductionService,
        {
          provide: PrismaService,
          useValue: {
            ...mockPrisma,
            $transaction: jest.fn((callback) => callback(tx)),
          },
        },
        { provide: TechnicalSheetsService, useValue: mockTechnicalSheets },
        { provide: StockService, useValue: mockStock },
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('remove consumo de lote em andamento', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.productionConsumption.findFirst.mockResolvedValue({
      id: 'cons-1',
      ingredientId: 'ing-1',
      quantity: new Prisma.Decimal('1000'),
      unit: Unit.G,
      unitPrice: new Prisma.Decimal('2.5'),
      ingredient: { id: 'ing-1', unit: Unit.KG },
    });
    tx.productionConsumption.deleteMany.mockResolvedValue({ count: 1 });

    await expect(
      service.removeConsumption('order-1', 'cons-1', 'user-1', 'rest-1'),
    ).resolves.toBeUndefined();

    expect(tx.productionConsumption.deleteMany).toHaveBeenCalledWith({
      where: { id: 'cons-1', orderId: 'order-1' },
    });
    expect(mockStock.credit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        ingredientId: 'ing-1',
        quantity: 1,
        type: StockMovementType.CONSUMPTION_REVERSAL,
        unitCost: 2.5,
        productionOrderId: 'order-1',
        productionConsumptionId: 'cons-1',
        createdBy: 'user-1',
      }),
    );
  });

  it('não encontra lote na remoção de consumo', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(null);

    await expect(
      service.removeConsumption('order-1', 'cons-1', 'user-1', 'rest-2'),
    ).rejects.toThrow(NotFoundException);
  });

  it('recusa remover consumo de lote fora de andamento', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.CLOSED,
    });

    await expect(
      service.removeConsumption('order-1', 'cons-1', 'user-1', 'rest-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('não encontra consumo para remover', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.productionConsumption.findFirst.mockResolvedValue(null);

    await expect(
      service.removeConsumption('order-1', 'cons-x', 'user-1', 'rest-1'),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('ProductionService — controles', () => {
  let service: ProductionService;
  const tx = {
    productionOrder: { findFirst: jest.fn() },
    productionControl: { create: jest.fn() },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProductionService,
        {
          provide: PrismaService,
          useValue: {
            ...mockPrisma,
            $transaction: jest.fn((callback) => callback(tx)),
          },
        },
        { provide: TechnicalSheetsService, useValue: mockTechnicalSheets },
        { provide: StockService, useValue: mockStock },
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('registra controle com data convertida', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.productionControl.create.mockResolvedValue({
      id: 'ctrl-1',
      orderId: 'order-1',
      stepId: null,
      type: ControlType.TEMPERATURE,
      measuredAt: new Date('2026-12-12T12:00:00Z'),
      value: new Prisma.Decimal('72'),
      unit: 'C',
      limitMin: new Prisma.Decimal('70'),
      limitMax: new Prisma.Decimal('75'),
      popRef: null,
      operator: 'Chef',
      action: null,
      notes: null,
    });

    const result = await service.addControl(
      'order-1',
      {
        type: ControlType.TEMPERATURE,
        measuredAt: '2026-12-12T12:00:00.000Z',
        value: 72,
        unit: 'C',
        limitMin: 70,
        limitMax: 75,
        operator: 'Chef',
      },
      'rest-1',
    );

    expect(tx.productionControl.create).toHaveBeenCalledWith({
      data: {
        orderId: 'order-1',
        type: ControlType.TEMPERATURE,
        measuredAt: new Date('2026-12-12T12:00:00Z'),
        value: 72,
        unit: 'C',
        limitMin: 70,
        limitMax: 75,
        popRef: null,
        operator: 'Chef',
        action: null,
        notes: null,
      },
    });
    expect(result.value).toBe(72);
    expect(result.limitMax).toBe(75);
  });

  it('recusa limite mínimo maior que o máximo', async () => {
    await expect(
      service.addControl(
        'order-1',
        {
          type: ControlType.TEMPERATURE,
          measuredAt: '2026-12-12T12:00:00.000Z',
          value: 72,
          unit: 'C',
          limitMin: 80,
          limitMax: 75,
        },
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('recusa controle fora de lote em andamento', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.PLANNED,
    });

    await expect(
      service.addControl(
        'order-1',
        {
          type: ControlType.TIME,
          measuredAt: '2026-12-12T12:00:00.000Z',
          value: 5,
          unit: 'MIN',
        },
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
  });
});

const consumptionFixture = {
  id: 'cons-1',
  orderId: 'order-1',
  ingredientId: 'ing-1',
  sourceLot: null,
  quantity: new Prisma.Decimal('80000'),
  unit: Unit.G,
  unitPrice: new Prisma.Decimal('2.5'),
  priceValidFrom: new Date('2026-11-01T00:00:00Z'),
  priceMissing: false,
  notes: null,
  ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
};

describe('ProductionService — fechamento e correção', () => {
  let service: ProductionService;
  const tx = {
    productionOrder: { findFirst: jest.fn(), updateMany: jest.fn() },
    auditLog: { create: jest.fn() },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProductionService,
        {
          provide: PrismaService,
          useValue: {
            ...mockPrisma,
            $transaction: jest.fn((callback) => callback(tx)),
          },
        },
        { provide: TechnicalSheetsService, useValue: mockTechnicalSheets },
        { provide: StockService, useValue: mockStock },
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('fecha lote em andamento, calcula a sobra e o custo/kg útil', async () => {
    tx.productionOrder.findFirst
      .mockResolvedValueOnce(
        orderFixture({
          status: ProductionStatus.IN_PROGRESS,
          consumptions: [consumptionFixture],
        }),
      )
      .mockResolvedValueOnce(
        orderFixture({
          status: ProductionStatus.CLOSED,
          actualWeight: new Prisma.Decimal('3.3'),
          actualPortions: 22,
          leftoverWeight: new Prisma.Decimal('0'),
          closedBy: 'user-1',
          closedAt: new Date('2026-12-12T18:00:00Z'),
          endAt: new Date('2026-12-12T18:00:00Z'),
          version: 2,
          consumptions: [consumptionFixture],
        }),
      );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.close(
      'order-1',
      { actualWeight: 3.3, actualPortions: 22, leftoverWeight: 99 },
      'user-1',
      'rest-1',
    );

    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        restaurantId: 'rest-1',
        status: ProductionStatus.IN_PROGRESS,
      },
      data: expect.objectContaining({
        actualWeight: 3.3,
        actualPortions: 22,
        leftoverWeight: 0,
        status: ProductionStatus.CLOSED,
        closedBy: 'user-1',
        closedAt: expect.any(Date),
        version: { increment: 1 },
      }),
    });
    expect(result.summary.adherence).toBeCloseTo(22 / 24, 10);
    expect(result.summary.deviationPortions).toBe(-2);
    expect(result.summary.conformingPortions).toBe(22);
    expect(result.summary.usefulWeight).toBeCloseTo(3.3, 10);
    expect(result.summary.costPerKgUseful).toBeCloseTo(200 / 3.3, 10);
    expect(result.summary.leftoverWeight).toBe(0);
    expect(result.summary.leftoverValue).toBe(0);
    expect(result.summary.costPerPortion).toBeCloseTo(200 / 22, 10);
    expect(mockStock.debit).not.toHaveBeenCalled();
    expect(mockStock.credit).not.toHaveBeenCalled();
  });

  it('grava a sobra calculada quando há excedente de peso', async () => {
    tx.productionOrder.findFirst
      .mockResolvedValueOnce(
        orderFixture({
          status: ProductionStatus.IN_PROGRESS,
          consumptions: [consumptionFixture],
        }),
      )
      .mockResolvedValueOnce(
        orderFixture({
          status: ProductionStatus.CLOSED,
          actualWeight: new Prisma.Decimal('3.6'),
          actualPortions: 22,
          leftoverWeight: new Prisma.Decimal('0.3'),
          version: 2,
          consumptions: [consumptionFixture],
        }),
      );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.close(
      'order-1',
      { actualWeight: 3.6, actualPortions: 22 },
      'user-1',
      'rest-1',
    );

    const data = tx.productionOrder.updateMany.mock.calls[0][0].data;
    expect(data.leftoverWeight).toBeCloseTo(0.3, 10);
    expect(result.summary.leftoverValue).toBeCloseTo(0.3 * (200 / 3.6), 10);
  });

  it('abate o valor da sobra das porções com política LEFTOVER_SEPARATE', async () => {
    tx.productionOrder.findFirst
      .mockResolvedValueOnce(
        orderFixture({
          status: ProductionStatus.IN_PROGRESS,
          consumptions: [consumptionFixture],
          sheetRevision: {
            ...revisionFixture,
            leftoverPolicy: LeftoverPolicy.LEFTOVER_SEPARATE,
          },
        }),
      )
      .mockResolvedValueOnce(
        orderFixture({
          status: ProductionStatus.CLOSED,
          actualWeight: new Prisma.Decimal('3.6'),
          actualPortions: 22,
          leftoverWeight: new Prisma.Decimal('0.3'),
          version: 2,
          consumptions: [consumptionFixture],
          sheetRevision: {
            ...revisionFixture,
            leftoverPolicy: LeftoverPolicy.LEFTOVER_SEPARATE,
          },
        }),
      );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.close(
      'order-1',
      { actualWeight: 3.6, actualPortions: 22 },
      'user-1',
      'rest-1',
    );

    const leftoverValue = 0.3 * (200 / 3.6);
    expect(result.summary.costAssignedToPortions).toBeCloseTo(
      200 - leftoverValue,
      10,
    );
    expect(result.summary.costPerPortion).toBeCloseTo(
      (200 - leftoverValue) / 22,
      10,
    );
  });

  it('recusa sobra negativa no fechamento', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.IN_PROGRESS }),
    );

    await expect(
      service.close(
        'order-1',
        { actualWeight: 3.0, actualPortions: 22 },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(tx.productionOrder.updateMany).not.toHaveBeenCalled();
  });

  it('exige peso e porções realizadas', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.IN_PROGRESS }),
    );

    await expect(
      service.close('order-1', {}, 'user-1', 'rest-1'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.close('order-1', { actualWeight: 3.3 }, 'user-1', 'rest-1'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.close('order-1', { actualPortions: 22 }, 'user-1', 'rest-1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('recusa rejeitadas maiores que as realizadas', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.IN_PROGRESS }),
    );

    await expect(
      service.close(
        'order-1',
        { actualWeight: 3.3, actualPortions: 22, rejectedPortions: 23 },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('recusa fechar lote fora de andamento', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.PLANNED }),
    );

    await expect(
      service.close(
        'order-1',
        { actualWeight: 3.3, actualPortions: 22 },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('recusa fechar lote fechado por outra requisição (guarda de escrita)', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.IN_PROGRESS }),
    );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.close(
        'order-1',
        { actualWeight: 3.3, actualPortions: 22 },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('corrige lote fechado recalculando a sobra quando peso/porções mudam', async () => {
    const closed = orderFixture({
      status: ProductionStatus.CLOSED,
      actualWeight: new Prisma.Decimal('3.3'),
      actualPortions: 22,
      closedBy: 'user-1',
      closedAt: new Date('2026-12-12T18:00:00Z'),
      version: 1,
    });
    tx.productionOrder.findFirst
      .mockResolvedValueOnce(closed)
      .mockResolvedValueOnce({
        ...closed,
        actualWeight: new Prisma.Decimal('3.5'),
        actualPortions: 23,
        leftoverWeight: new Prisma.Decimal('0.05'),
        version: 2,
      });
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });
    tx.auditLog.create.mockResolvedValue({ id: 'log-1' });

    const result = await service.correct(
      'order-1',
      { version: 1, actualWeight: 3.5, actualPortions: 23 },
      'admin-1',
      'rest-1',
    );

    const data = tx.productionOrder.updateMany.mock.calls[0][0].data;
    expect(data.actualWeight).toBe(3.5);
    expect(data.actualPortions).toBe(23);
    expect(data.leftoverWeight).toBeCloseTo(0.05, 10);
    expect(data.version).toEqual({ increment: 1 });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        restaurantId: 'rest-1',
        userId: 'admin-1',
        entity: 'ProductionOrder',
        entityId: 'order-1',
        action: 'CORRECT',
        before: expect.objectContaining({
          actualWeight: 3.3,
          actualPortions: 22,
          version: 1,
        }),
        after: expect.objectContaining({
          actualWeight: 3.5,
          actualPortions: 23,
          version: 2,
        }),
      }),
    });
    expect(result.status).toBe(ProductionStatus.CLOSED);
    expect(result.version).toBe(2);
  });

  it('preserva a sobra na correção que não altera peso nem porções', async () => {
    const closed = orderFixture({
      status: ProductionStatus.CLOSED,
      actualWeight: new Prisma.Decimal('3.3'),
      actualPortions: 22,
      leftoverWeight: new Prisma.Decimal('0.1'),
      version: 1,
    });
    tx.productionOrder.findFirst
      .mockResolvedValueOnce(closed)
      .mockResolvedValueOnce({ ...closed, notes: 'ajuste', version: 2 });
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });
    tx.auditLog.create.mockResolvedValue({ id: 'log-1' });

    await service.correct(
      'order-1',
      { version: 1, notes: 'ajuste' },
      'admin-1',
      'rest-1',
    );

    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { notes: 'ajuste', version: { increment: 1 } },
      }),
    );
  });

  it('recusa correção que resultaria em sobra negativa', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({
        status: ProductionStatus.CLOSED,
        actualWeight: new Prisma.Decimal('3.3'),
        actualPortions: 22,
        version: 1,
      }),
    );

    await expect(
      service.correct(
        'order-1',
        { version: 1, actualPortions: 23 },
        'admin-1',
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(tx.productionOrder.updateMany).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('recusa correção com versão divergente sem gravar auditoria', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({
        status: ProductionStatus.CLOSED,
        actualWeight: new Prisma.Decimal('3.3'),
        actualPortions: 22,
        version: 2,
      }),
    );

    await expect(
      service.correct(
        'order-1',
        { version: 1, actualWeight: 3.5, actualPortions: 23 },
        'admin-1',
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('recusa corrigir lote alterado por outra requisição sem gravar auditoria', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({
        status: ProductionStatus.CLOSED,
        actualWeight: new Prisma.Decimal('3.3'),
        actualPortions: 22,
        version: 1,
      }),
    );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.correct(
        'order-1',
        { version: 1, actualWeight: 3.5, actualPortions: 23 },
        'admin-1',
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('recusa corrigir lote em andamento', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.IN_PROGRESS }),
    );

    await expect(
      service.correct(
        'order-1',
        { version: 1, actualWeight: 3.5, actualPortions: 23 },
        'admin-1',
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
  });
});
