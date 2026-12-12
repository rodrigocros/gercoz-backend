import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { FactorKind, FactorStatus } from '@prisma/client';
import { YieldsService } from './yields.service';
import { PrismaService } from '../common/prisma.service';

const factorFixture = {
  id: 'factor-1',
  restaurantId: 'rest-1',
  ingredientId: 'ing-1',
  kind: FactorKind.FCO,
  cut: null,
  method: 'Cozimento',
  equipment: null,
  weighingPoint: 'PC',
  value: 0.72,
  source: 'AF-R07',
  sourceRef: 'L-1',
  status: FactorStatus.REFERENCE,
  sampleSize: null,
  validFrom: null,
  validTo: null,
  createdBy: 'user-1',
  approvedBy: null,
  approvedAt: null,
  notes: null,
  createdAt: new Date('2026-02-01'),
};

const mockPrisma = {
  ingredient: { findFirst: jest.fn() },
  technicalSheetRevision: { findFirst: jest.fn() },
  yieldFactor: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  yieldTrial: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
  },
};

describe('YieldsService — fatores', () => {
  let service: YieldsService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        YieldsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<YieldsService>(YieldsService);
  });

  it('lista fatores escopados ao restaurante e filtrados', async () => {
    mockPrisma.yieldFactor.findMany.mockResolvedValue([factorFixture]);

    await service.findFactors(
      { ingredientId: 'ing-1', status: FactorStatus.APPROVED },
      'rest-1',
    );

    expect(mockPrisma.yieldFactor.findMany).toHaveBeenCalledWith({
      where: {
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        status: FactorStatus.APPROVED,
      },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('cria fator como REFERENCE com restaurante e autor do chamador', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue({
      id: 'ing-1',
      restaurantId: 'rest-1',
    });
    mockPrisma.yieldFactor.create.mockResolvedValue(factorFixture);

    await service.createFactor(
      {
        ingredientId: 'ing-1',
        kind: FactorKind.FCO,
        method: 'Cozimento',
        weighingPoint: 'PC',
        value: 0.72,
        source: 'AF-R07',
      },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.ingredient.findFirst).toHaveBeenCalledWith({
      where: { id: 'ing-1', restaurantId: 'rest-1' },
    });
    expect(mockPrisma.yieldFactor.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        restaurantId: 'rest-1',
        createdBy: 'user-1',
        status: FactorStatus.REFERENCE,
        kind: FactorKind.FCO,
        ingredientId: 'ing-1',
        value: 0.72,
      }),
    });
  });

  it('recusa fator para insumo de outro restaurante', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue(null);

    await expect(
      service.createFactor(
        { ingredientId: 'ing-2', kind: FactorKind.FC, value: 1.1 },
        'user-1',
        'rest-2',
      ),
    ).rejects.toThrow(NotFoundException);
    expect(mockPrisma.yieldFactor.create).not.toHaveBeenCalled();
  });

  it('recusa editar fator aprovado', async () => {
    mockPrisma.yieldFactor.findFirst.mockResolvedValue({
      ...factorFixture,
      status: FactorStatus.APPROVED,
    });

    await expect(
      service.updateFactor('factor-1', { value: 0.8 }, 'rest-1'),
    ).rejects.toThrow(ConflictException);
    expect(mockPrisma.yieldFactor.update).not.toHaveBeenCalled();
  });

  it('recusa editar fator inativo', async () => {
    mockPrisma.yieldFactor.findFirst.mockResolvedValue({
      ...factorFixture,
      status: FactorStatus.INACTIVE,
    });

    await expect(
      service.updateFactor('factor-1', { value: 0.8 }, 'rest-1'),
    ).rejects.toThrow(ConflictException);
    expect(mockPrisma.yieldFactor.update).not.toHaveBeenCalled();
  });

  it('aprova fator gravando autor e data', async () => {
    mockPrisma.yieldFactor.findFirst.mockResolvedValue(factorFixture);
    mockPrisma.yieldFactor.update.mockResolvedValue({
      ...factorFixture,
      status: FactorStatus.APPROVED,
    });

    await service.approveFactor('factor-1', 'user-2', 'rest-1');

    expect(mockPrisma.yieldFactor.update).toHaveBeenCalledWith({
      where: { id: 'factor-1' },
      data: {
        status: FactorStatus.APPROVED,
        approvedBy: 'user-2',
        approvedAt: expect.any(Date),
      },
    });
  });

  it('recusa homologar fator de ensaio com menos de 3 lotes', async () => {
    mockPrisma.yieldFactor.findFirst.mockResolvedValue({
      ...factorFixture,
      status: FactorStatus.MEASURED,
      sampleSize: 2,
    });

    await expect(
      service.approveFactor('factor-1', 'user-2', 'rest-1'),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.yieldFactor.update).not.toHaveBeenCalled();
  });

  it('desativa fator com escopo de restaurante e 404 quando não existe', async () => {
    mockPrisma.yieldFactor.findFirst.mockResolvedValue(factorFixture);
    mockPrisma.yieldFactor.update.mockResolvedValue({
      ...factorFixture,
      status: FactorStatus.INACTIVE,
    });

    await service.deactivateFactor('factor-1', 'rest-1');
    expect(mockPrisma.yieldFactor.update).toHaveBeenCalledWith({
      where: { id: 'factor-1' },
      data: { status: FactorStatus.INACTIVE },
    });

    mockPrisma.yieldFactor.findFirst.mockResolvedValue(null);
    await expect(
      service.deactivateFactor('factor-x', 'rest-1'),
    ).rejects.toThrow(NotFoundException);
  });
});

const trialFixture = {
  id: 'trial-1',
  restaurantId: 'rest-1',
  sheetRevisionId: 'rev-1',
  ingredientId: 'ing-1',
  factorId: null,
  lotCode: 'L-1',
  performedAt: new Date('2026-02-01'),
  operator: 'Chef',
  method: 'Cozimento',
  equipment: 'Forno',
  weighingPoint: 'PC',
  pb: 5.5,
  pl: 5,
  pc: 3.6,
  trimmings: null,
  broth: null,
  fc: 1.1,
  fco: 0.72,
  globalYield: 3.6 / 5.5,
  notes: null,
  createdAt: new Date('2026-02-01'),
};

describe('YieldsService — ensaios', () => {
  let service: YieldsService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        YieldsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<YieldsService>(YieldsService);
  });

  it('registra ensaio calculando FC, FCo e rendimento global', async () => {
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
      id: 'rev-1',
    });
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1' });
    mockPrisma.yieldTrial.create.mockResolvedValue(trialFixture);

    await service.createTrial(
      {
        sheetRevisionId: 'rev-1',
        ingredientId: 'ing-1',
        lotCode: 'L-1',
        performedAt: '2026-02-01',
        operator: 'Chef',
        method: 'Cozimento',
        equipment: 'Forno',
        weighingPoint: 'PC',
        pb: 5.5,
        pl: 5,
        pc: 3.6,
      },
      'rest-1',
    );

    expect(mockPrisma.yieldTrial.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        restaurantId: 'rest-1',
        sheetRevisionId: 'rev-1',
        ingredientId: 'ing-1',
        performedAt: new Date('2026-02-01'),
        pb: 5.5,
        pl: 5,
        pc: 3.6,
        fc: 1.1,
        fco: 0.72,
        globalYield: expect.closeTo(3.6 / 5.5, 10),
      }),
    });
  });

  it('recusa ensaio com PL zero antes de gravar', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1' });

    await expect(
      service.createTrial(
        {
          ingredientId: 'ing-1',
          performedAt: '2026-02-01',
          pb: 1,
          pl: 0,
          pc: 1,
        },
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.yieldTrial.create).not.toHaveBeenCalled();
  });

  it('recusa revisão de outro restaurante com 404', async () => {
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(null);

    await expect(
      service.createTrial(
        {
          sheetRevisionId: 'rev-x',
          performedAt: '2026-02-01',
          pb: 1,
          pl: 1,
          pc: 1,
        },
        'rest-2',
      ),
    ).rejects.toThrow(NotFoundException);
    expect(mockPrisma.yieldTrial.create).not.toHaveBeenCalled();
  });

  it('lista ensaios escopados ao restaurante', async () => {
    mockPrisma.yieldTrial.findMany.mockResolvedValue([trialFixture]);

    await service.findTrials({ ingredientId: 'ing-1' }, 'rest-1');

    expect(mockPrisma.yieldTrial.findMany).toHaveBeenCalledWith({
      where: { restaurantId: 'rest-1', ingredientId: 'ing-1' },
      orderBy: { performedAt: 'desc' },
    });
  });

  it('detalhe de ensaio de outro restaurante responde 404', async () => {
    mockPrisma.yieldTrial.findFirst.mockResolvedValue(null);

    await expect(service.findTrial('trial-1', 'rest-2')).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('YieldsService — AF-R07', () => {
  let service: YieldsService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        YieldsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<YieldsService>(YieldsService);
  });

  it('agrega ΣPC/ΣPL por insumo e critérios', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1' });
    mockPrisma.yieldTrial.findMany.mockResolvedValue([
      { pb: 5.5, pl: 5, pc: 3.6 },
      { pb: 5.4, pl: 5, pc: 3.5 },
      { pb: 5.6, pl: 5.1, pc: 3.6 },
    ]);

    const result = await service.aggregateTrials(
      { ingredientId: 'ing-1', method: 'Cozimento' },
      'rest-1',
    );

    expect(mockPrisma.yieldTrial.findMany).toHaveBeenCalledWith({
      where: {
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        method: 'Cozimento',
      },
      orderBy: { performedAt: 'asc' },
    });
    expect(result.count).toBe(3);
    expect(result.fco).toBeCloseTo(10.7 / 15.1, 10);
    expect(result.minFco).toBeCloseTo(0.7, 10);
    expect(result.maxFco).toBeCloseTo(0.72, 10);
  });

  it('cria fator MEASURED com sampleSize igual ao número de ensaios', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1' });
    mockPrisma.yieldTrial.findMany.mockResolvedValue([
      { pb: 5.5, pl: 5, pc: 3.6 },
      { pb: 5.4, pl: 5, pc: 3.5 },
      { pb: 5.6, pl: 5.1, pc: 3.6 },
    ]);
    mockPrisma.yieldFactor.create.mockResolvedValue({ id: 'factor-new' });

    await service.createFactorFromTrials(
      {
        kind: FactorKind.FCO,
        ingredientId: 'ing-1',
        method: 'Cozimento',
        performedFrom: '2026-02-01',
        performedTo: '2026-02-28',
      },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.yieldFactor.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        restaurantId: 'rest-1',
        createdBy: 'user-1',
        status: FactorStatus.MEASURED,
        kind: FactorKind.FCO,
        ingredientId: 'ing-1',
        sampleSize: 3,
        source: 'AF-R07',
        value: expect.closeTo(10.7 / 15.1, 10),
      }),
    });
  });

  it('recusa criar fator sem nenhum ensaio comparável', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1' });
    mockPrisma.yieldTrial.findMany.mockResolvedValue([]);

    await expect(
      service.createFactorFromTrials(
        { kind: FactorKind.FCO, ingredientId: 'ing-1' },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.yieldFactor.create).not.toHaveBeenCalled();
  });

  it('aplica o período na consulta dos ensaios', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1' });
    mockPrisma.yieldTrial.findMany.mockResolvedValue([]);

    await service.aggregateTrials(
      {
        ingredientId: 'ing-1',
        performedFrom: '2026-02-01',
        performedTo: '2026-02-28',
      },
      'rest-1',
    );

    expect(mockPrisma.yieldTrial.findMany).toHaveBeenCalledWith({
      where: {
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        performedAt: {
          gte: new Date('2026-02-01'),
          lte: new Date('2026-02-28'),
        },
      },
      orderBy: { performedAt: 'asc' },
    });
  });
});
