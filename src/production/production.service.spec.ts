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
  Unit,
} from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { ProductionService } from './production.service';

const revisionFixture = {
  id: 'rev-1',
  sheetId: 'sheet-1',
  revisionNumber: 1,
  status: RevisionStatus.APPROVED,
  supersededAt: null,
  yieldWeight: new Prisma.Decimal('3.6'),
  yieldUnit: Unit.KG,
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

describe('ProductionService — criação e leitura', () => {
  let service: ProductionService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProductionService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('cria lote herdando o planejado da revisão', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
      revisionFixture,
    );
    mockPrisma.productionOrder.create.mockResolvedValue(orderFixture());

    const result = await service.create(
      { code: 'LOTE-1', sheetRevisionId: 'rev-1' },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.productionOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          restaurantId: 'rest-1',
          code: 'LOTE-1',
          sheetRevisionId: 'rev-1',
          status: ProductionStatus.PLANNED,
          plannedWeight: new Prisma.Decimal('3.6'),
          plannedPortions: 24,
          createdBy: 'user-1',
        }),
      }),
    );
    expect(result.status).toBe(ProductionStatus.PLANNED);
    expect(result.plannedWeight).toBe(3.6);
  });

  it('usa o planejado explícito do DTO quando informado', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
      revisionFixture,
    );
    mockPrisma.productionOrder.create.mockResolvedValue(
      orderFixture({
        plannedWeight: new Prisma.Decimal('5'),
        plannedPortions: 30,
      }),
    );

    await service.create(
      {
        code: 'LOTE-1',
        sheetRevisionId: 'rev-1',
        plannedWeight: 5,
        plannedPortions: 30,
      },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.productionOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ plannedWeight: 5, plannedPortions: 30 }),
      }),
    );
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
      deviations: [{
        id: 'dev-1', code: 'DV-2026-0001', status: 'OPEN', severity: 'HIGH',
        requirement: 'Temperatura', openedAt: new Date('2026-12-14T10:00:00Z'),
      }],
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
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('atualiza lote planejado quando a versão confere', async () => {
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ version: 2, plannedPortions: 30 }),
    );

    const result = await service.update(
      'order-1',
      { version: 1, plannedPortions: 30 },
      'rest-1',
    );

    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        restaurantId: 'rest-1',
        status: ProductionStatus.PLANNED,
        version: 1,
      },
      data: { plannedPortions: 30, version: { increment: 1 } },
    });
    expect(result.version).toBe(2);
  });

  it('recusa versão divergente com 409', async () => {
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });
    tx.productionOrder.findFirst.mockResolvedValue({ id: 'order-1' });

    await expect(
      service.update('order-1', { version: 1, plannedPortions: 30 }, 'rest-1'),
    ).rejects.toThrow(ConflictException);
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
    tx.productionOrder.findFirst.mockResolvedValue({ id: 'order-1', startAt: null });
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

    const result = await service.cancel('order-1', 'rest-1');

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
  });

  it('recusa cancelar lote fechado', async () => {
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.CLOSED }),
    );

    await expect(service.cancel('order-1', 'rest-1')).rejects.toThrow(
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
      'rest-1',
    );

    expect(tx.productionConsumption.update).toHaveBeenCalledWith({
      where: { id: 'cons-1' },
      data: { quantity: 750 },
      include: { ingredient: { select: { id: true, name: true, unit: true } } },
    });
    expect(result.unitPrice).toBe(2.5);
    expect(result.lineCost).toBe(1.875);
  });

  it('recusa editar consumo de lote fechado', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.CLOSED,
    });

    await expect(
      service.updateConsumption('order-1', 'cons-1', { quantity: 750 }, 'rest-1'),
    ).rejects.toThrow(ConflictException);
  });
});

describe('ProductionService — remoção de consumo', () => {
  let service: ProductionService;
  const tx = {
    productionOrder: { findFirst: jest.fn() },
    productionConsumption: { deleteMany: jest.fn() },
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
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('remove consumo de lote em andamento', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.productionConsumption.deleteMany.mockResolvedValue({ count: 1 });

    await expect(
      service.removeConsumption('order-1', 'cons-1', 'rest-1'),
    ).resolves.toBeUndefined();

    expect(tx.productionConsumption.deleteMany).toHaveBeenCalledWith({
      where: { id: 'cons-1', orderId: 'order-1' },
    });
  });

  it('não encontra lote na remoção de consumo', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(null);

    await expect(
      service.removeConsumption('order-1', 'cons-1', 'rest-2'),
    ).rejects.toThrow(NotFoundException);
  });

  it('recusa remover consumo de lote fora de andamento', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.CLOSED,
    });

    await expect(
      service.removeConsumption('order-1', 'cons-1', 'rest-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('não encontra consumo para remover', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.productionConsumption.deleteMany.mockResolvedValue({ count: 0 });

    await expect(
      service.removeConsumption('order-1', 'cons-x', 'rest-1'),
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
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('fecha lote em andamento e calcula aderência, desvio e custo', async () => {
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
          actualWeight: new Prisma.Decimal('3300'),
          actualPortions: 22,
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
      { actualWeight: 3300, actualPortions: 22 },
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
        actualWeight: 3300,
        actualPortions: 22,
        status: ProductionStatus.CLOSED,
        closedBy: 'user-1',
        closedAt: expect.any(Date),
        version: { increment: 1 },
      }),
    });
    expect(result.summary.adherence).toBeCloseTo(22 / 24, 10);
    expect(result.summary.deviationPortions).toBe(-2);
    expect(result.summary.conformingPortions).toBe(22);
    expect(result.summary.costPerPortion).toBeCloseTo(200 / 22, 10);
  });

  it('exige peso ou porções realizadas', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.IN_PROGRESS }),
    );

    await expect(
      service.close('order-1', {}, 'user-1', 'rest-1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('recusa rejeitadas maiores que as realizadas', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.IN_PROGRESS }),
    );

    await expect(
      service.close(
        'order-1',
        { actualPortions: 22, rejectedPortions: 23 },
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
      service.close('order-1', { actualPortions: 22 }, 'user-1', 'rest-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('recusa fechar lote fechado por outra requisição (guarda de escrita)', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.IN_PROGRESS }),
    );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.close('order-1', { actualPortions: 22 }, 'user-1', 'rest-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('corrige lote fechado mantendo CLOSED e gravando auditoria', async () => {
    const closed = orderFixture({
      status: ProductionStatus.CLOSED,
      actualWeight: new Prisma.Decimal('3300'),
      actualPortions: 22,
      closedBy: 'user-1',
      closedAt: new Date('2026-12-12T18:00:00Z'),
      version: 1,
    });
    tx.productionOrder.findFirst
      .mockResolvedValueOnce(closed)
      .mockResolvedValueOnce({
        ...closed,
        actualPortions: 23,
        version: 2,
      });
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });
    tx.auditLog.create.mockResolvedValue({ id: 'log-1' });

    const result = await service.correct(
      'order-1',
      { version: 1, actualPortions: 23 },
      'admin-1',
      'rest-1',
    );

    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        restaurantId: 'rest-1',
        status: ProductionStatus.CLOSED,
        version: 1,
      },
      data: {
        actualPortions: 23,
        version: { increment: 1 },
      },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        restaurantId: 'rest-1',
        userId: 'admin-1',
        entity: 'ProductionOrder',
        entityId: 'order-1',
        action: 'CORRECT',
        before: expect.objectContaining({ actualPortions: 22, version: 1 }),
        after: expect.objectContaining({ actualPortions: 23, version: 2 }),
      }),
    });
    expect(result.status).toBe(ProductionStatus.CLOSED);
    expect(result.version).toBe(2);
  });

  it('recusa correção com versão divergente sem gravar auditoria', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.CLOSED, version: 2 }),
    );

    await expect(
      service.correct('order-1', { version: 1, actualPortions: 23 }, 'admin-1', 'rest-1'),
    ).rejects.toThrow(ConflictException);
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('recusa corrigir lote alterado por outra requisição sem gravar auditoria', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.CLOSED, version: 1 }),
    );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.correct(
        'order-1',
        { version: 1, actualPortions: 23 },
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
      service.correct('order-1', { version: 1, actualPortions: 23 }, 'admin-1', 'rest-1'),
    ).rejects.toThrow(ConflictException);
  });
});
