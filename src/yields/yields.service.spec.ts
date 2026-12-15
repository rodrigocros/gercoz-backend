import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { YieldsService } from './yields.service';
import { PrismaService } from '../common/prisma.service';

const factorRecord = {
  id: 'MAN-ABC',
  categoryId: 'cat-1',
  foodId: 'food-1',
  descricaoOriginal: 'Coxa de frango',
  methodId: 'met-1',
  metodoOriginal: 'Assada',
  presentationId: 'pres-1',
  factorTypeId: 'type-1',
  fator: '0.63',
  rendimentoPercentual: '63',
  fatorComResiduos: null,
  sampleSize: null,
  incerteza: null,
  minFactor: null,
  maxFactor: null,
  tempCentroEstudoC: null,
  denominatorId: 'den-1',
  numeratorId: 'num-1',
  sourceId: 'src-1',
  localizador: null,
  statusId: 'st-1',
  observacao: null,
  isManual: true,
  createdAt: new Date('2026-12-15T00:00:00.000Z'),
  category: { id: 'cat-1', name: 'Aves' },
  food: { id: 'food-1', name: 'Coxa de frango' },
  method: { id: 'met-1', name: 'Assada' },
  presentation: { id: 'pres-1', name: 'Cadastro manual' },
  factorType: { id: 'type-1', name: 'FCy publicado (PC/PL)' },
  denominator: { id: 'den-1', name: 'Peso cru limpo' },
  numerator: { id: 'num-1', name: 'Peso após cocção' },
  source: { id: 'src-1', name: 'Pereira (2017), UFCG', url: null },
  status: { id: 'st-1', name: 'Cadastro manual' },
};

const mockPrisma = {
  yieldCatalogFactor: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  yieldCategory: { upsert: jest.fn() },
  yieldFood: { upsert: jest.fn(), findUnique: jest.fn() },
  yieldMethod: { upsert: jest.fn(), findUnique: jest.fn() },
  yieldFactorType: { upsert: jest.fn() },
  yieldPresentation: { upsert: jest.fn() },
  yieldCatalogStatus: { upsert: jest.fn() },
  yieldSource: { upsert: jest.fn() },
  yieldBasis: { upsert: jest.fn() },
  yieldFoodCategory: { upsert: jest.fn() },
  sheetItem: { count: jest.fn() },
};

describe('YieldsService — CRUD do catálogo', () => {
  let service: YieldsService;

  beforeEach(async () => {
    jest.resetAllMocks();
    mockPrisma.yieldCategory.upsert.mockResolvedValue({ id: 'cat-1' });
    mockPrisma.yieldFood.upsert.mockResolvedValue({ id: 'food-1', name: 'Coxa de frango' });
    mockPrisma.yieldMethod.upsert.mockResolvedValue({ id: 'met-1', name: 'Assada' });
    mockPrisma.yieldFactorType.upsert.mockResolvedValue({ id: 'type-1' });
    mockPrisma.yieldPresentation.upsert.mockResolvedValue({ id: 'pres-1' });
    mockPrisma.yieldCatalogStatus.upsert.mockResolvedValue({ id: 'st-1' });
    mockPrisma.yieldSource.upsert.mockResolvedValue({ id: 'src-1' });
    mockPrisma.yieldBasis.upsert
      .mockResolvedValueOnce({ id: 'den-1' })
      .mockResolvedValueOnce({ id: 'num-1' });
    mockPrisma.yieldFoodCategory.upsert.mockResolvedValue({});
    mockPrisma.yieldFood.findUnique.mockResolvedValue({ name: 'Coxa de frango' });
    mockPrisma.yieldMethod.findUnique.mockResolvedValue({ name: 'Assada' });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        YieldsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<YieldsService>(YieldsService);
  });

  it('cria fator manual reaproveitando/criando dimensões normalizadas', async () => {
    mockPrisma.yieldCatalogFactor.create.mockResolvedValue(factorRecord);

    const result = await service.createCatalogFactor({
      category: 'Aves',
      food: 'Coxa de frango',
      method: 'Assada',
      factorType: 'FCy publicado (PC/PL)',
      fator: 0.63,
      baseDenominador: 'Peso cru limpo',
      baseNumerador: 'Peso após cocção',
      fonte: 'Pereira (2017), UFCG',
    });

    expect(mockPrisma.yieldCategory.upsert).toHaveBeenCalledWith({
      where: { name: 'Aves' },
      create: { name: 'Aves' },
      update: {},
    });
    expect(mockPrisma.yieldBasis.upsert).toHaveBeenNthCalledWith(1, {
      where: {
        kind_name: { kind: 'DENOMINATOR', name: 'Peso cru limpo' },
      },
      create: { kind: 'DENOMINATOR', name: 'Peso cru limpo' },
      update: {},
    });
    expect(mockPrisma.yieldBasis.upsert).toHaveBeenNthCalledWith(2, {
      where: {
        kind_name: { kind: 'NUMERATOR', name: 'Peso após cocção' },
      },
      create: { kind: 'NUMERATOR', name: 'Peso após cocção' },
      update: {},
    });
    expect(mockPrisma.yieldFoodCategory.upsert).toHaveBeenCalledWith({
      where: { foodId_categoryId: { foodId: 'food-1', categoryId: 'cat-1' } },
      create: { foodId: 'food-1', categoryId: 'cat-1' },
      update: {},
    });
    expect(mockPrisma.yieldCatalogFactor.create).toHaveBeenCalled();
    expect(mockPrisma.yieldCatalogFactor.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        id: expect.stringMatching(/^MAN-/),
        categoryId: 'cat-1',
        foodId: 'food-1',
        descricaoOriginal: 'Coxa de frango',
        methodId: 'met-1',
        metodoOriginal: 'Assada',
        presentationId: 'pres-1',
        factorTypeId: 'type-1',
        fator: 0.63,
        rendimentoPercentual: 63,
        denominatorId: 'den-1',
        numeratorId: 'num-1',
        sourceId: 'src-1',
        statusId: 'st-1',
        isManual: true,
      }),
    );
    expect(mockPrisma.yieldCatalogFactor.create.mock.calls[0][0].include).toBeDefined();
    expect(result).toEqual(
      expect.objectContaining({
        id: 'MAN-ABC',
        fator: 0.63,
        rendimentoPercentual: 63,
        isManual: true,
      }),
    );
  });

  it('atualiza fator manual e recalcula rendimento quando só muda o fator', async () => {
    mockPrisma.yieldCatalogFactor.findUnique.mockResolvedValue(factorRecord);
    mockPrisma.yieldCatalogFactor.update.mockResolvedValue({
      ...factorRecord,
      fator: '0.7',
      rendimentoPercentual: '70',
    });

    const result = await service.updateCatalogFactor('MAN-ABC', { fator: 0.7 });

    expect(mockPrisma.yieldCatalogFactor.update).toHaveBeenCalled();
    expect(mockPrisma.yieldCatalogFactor.update.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        where: { id: 'MAN-ABC' },
        data: { fator: 0.7, rendimentoPercentual: 70 },
      }),
    );
    expect(result.fator).toBe(0.7);
    expect(result.rendimentoPercentual).toBe(70);
  });

  it('recusa editar fator importado do catálogo', async () => {
    mockPrisma.yieldCatalogFactor.findUnique.mockResolvedValue({
      ...factorRecord,
      isManual: false,
    });

    await expect(
      service.updateCatalogFactor('UFCG-128', { fator: 0.7 }),
    ).rejects.toThrow(ConflictException);
    expect(mockPrisma.yieldCatalogFactor.update).not.toHaveBeenCalled();
  });

  it('lança 404 ao editar fator inexistente', async () => {
    mockPrisma.yieldCatalogFactor.findUnique.mockResolvedValue(null);

    await expect(
      service.updateCatalogFactor('MAN-X', { fator: 0.7 }),
    ).rejects.toThrow(NotFoundException);
  });

  it('exclui fator manual quando não está em uso em fichas', async () => {
    mockPrisma.yieldCatalogFactor.findUnique.mockResolvedValue(factorRecord);
    mockPrisma.sheetItem.count.mockResolvedValue(0);
    mockPrisma.yieldCatalogFactor.delete.mockResolvedValue(factorRecord);

    await service.deleteCatalogFactor('MAN-ABC');

    expect(mockPrisma.sheetItem.count).toHaveBeenCalledWith({
      where: {
        OR: [{ factorId: 'MAN-ABC' }, { fcoFactorId: 'MAN-ABC' }],
      },
    });
    expect(mockPrisma.yieldCatalogFactor.delete).toHaveBeenCalledWith({
      where: { id: 'MAN-ABC' },
    });
  });

  it('recusa excluir fator em uso em ficha técnica', async () => {
    mockPrisma.yieldCatalogFactor.findUnique.mockResolvedValue(factorRecord);
    mockPrisma.sheetItem.count.mockResolvedValue(2);

    await expect(service.deleteCatalogFactor('MAN-ABC')).rejects.toThrow(
      ConflictException,
    );
    expect(mockPrisma.yieldCatalogFactor.delete).not.toHaveBeenCalled();
  });

  it('recusa excluir fator importado do catálogo', async () => {
    mockPrisma.yieldCatalogFactor.findUnique.mockResolvedValue({
      ...factorRecord,
      isManual: false,
    });

    await expect(service.deleteCatalogFactor('UFCG-128')).rejects.toThrow(
      ConflictException,
    );
    expect(mockPrisma.yieldCatalogFactor.delete).not.toHaveBeenCalled();
  });
});
