import { Test, TestingModule } from '@nestjs/testing';
import { YieldsService } from './yields.service';
import { PrismaService } from '../common/prisma.service';

const mockPrisma = {
  yieldCatalogFactor: { findMany: jest.fn(), count: jest.fn() },
  yieldCategory: { findMany: jest.fn() },
  yieldFood: { findMany: jest.fn() },
  yieldMethod: { findMany: jest.fn() },
  yieldFactorType: { findMany: jest.fn() },
  yieldPresentation: { findMany: jest.fn() },
  yieldCatalogStatus: { findMany: jest.fn() },
  yieldSource: { findMany: jest.fn() },
  yieldBasis: { findMany: jest.fn() },
};

describe('YieldsService — catálogo', () => {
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

  it('lista o catálogo com filtros e converte decimais em números', async () => {
    mockPrisma.yieldCatalogFactor.count.mockResolvedValue(1);
    mockPrisma.yieldCatalogFactor.findMany.mockResolvedValue([
      {
        id: 'UFCG-128',
        fator: '0.63',
        rendimentoPercentual: '63.00',
        fatorComResiduos: '0.7',
        minFactor: null,
        maxFactor: null,
        isManual: false,
        category: { id: 'cat-1', name: 'Aves' },
        food: { id: 'food-1', name: 'Coxa de frango' },
        method: { id: 'met-1', name: 'Assada' },
      },
    ]);

    const result = await service.findCatalogFactors({
      categoryId: 'cat-1',
      foodId: 'food-1',
      methodId: 'met-1',
      factorTypeId: 'type-1',
    });

    expect(mockPrisma.yieldCatalogFactor.findMany).toHaveBeenCalledWith({
      where: {
        archivedAt: null,
        categoryId: 'cat-1',
        foodId: 'food-1',
        methodId: 'met-1',
        factorTypeId: 'type-1',
      },
      orderBy: [
        { category: { name: 'asc' } },
        { food: { name: 'asc' } },
        { method: { name: 'asc' } },
        { id: 'asc' },
      ],
      skip: 0,
      take: 50,
      include: expect.any(Object),
    });
    expect(result).toMatchObject({
      total: 1,
      page: 1,
      pageSize: 50,
      totalPages: 1,
    });
    expect(result.items[0]).toEqual(
      expect.objectContaining({
        id: 'UFCG-128',
        fator: 0.63,
        rendimentoPercentual: 63,
        fatorComResiduos: 0.7,
        minFactor: null,
        maxFactor: null,
        isManual: false,
      }),
    );
  });

  it('busca textual em alimento, descrição, método, categoria e código', async () => {
    mockPrisma.yieldCatalogFactor.count.mockResolvedValue(0);
    mockPrisma.yieldCatalogFactor.findMany.mockResolvedValue([]);

    await service.findCatalogFactors({ search: '  frango  ' });

    const where = mockPrisma.yieldCatalogFactor.findMany.mock.calls[0][0].where;
    expect(where.OR).toHaveLength(5);
    expect(where.OR[0]).toEqual({
      id: { contains: 'frango', mode: 'insensitive' },
    });
  });

  it('pagina no servidor com limite máximo e filtra por ids', async () => {
    mockPrisma.yieldCatalogFactor.count.mockResolvedValue(120);
    mockPrisma.yieldCatalogFactor.findMany.mockResolvedValue([]);

    const result = await service.findCatalogFactors({
      page: '2',
      pageSize: '500',
      ids: 'f1, f2, f1',
    });

    expect(mockPrisma.yieldCatalogFactor.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: ['f1', 'f2'] } }),
        skip: 200,
        take: 200,
      }),
    );
    expect(result).toMatchObject({
      items: [],
      total: 120,
      page: 2,
      pageSize: 200,
      totalPages: 1,
    });
  });

  it('devolve metadados das dimensões do catálogo', async () => {
    mockPrisma.yieldCategory.findMany.mockResolvedValue([
      { id: 'cat-1', name: 'Aves' },
    ]);
    mockPrisma.yieldFood.findMany.mockResolvedValue([
      {
        id: 'food-1',
        name: 'Coxa de frango',
        categories: [{ categoryId: 'cat-1' }],
      },
    ]);
    mockPrisma.yieldMethod.findMany.mockResolvedValue([
      { id: 'met-1', name: 'Assada' },
    ]);
    mockPrisma.yieldFactorType.findMany.mockResolvedValue([
      { id: 'type-1', name: 'FCy publicado (PC/PL)' },
    ]);
    mockPrisma.yieldPresentation.findMany.mockResolvedValue([
      { id: 'pres-1', name: 'Cadastro manual' },
    ]);
    mockPrisma.yieldCatalogStatus.findMany.mockResolvedValue([
      { id: 'st-1', name: 'Cadastro manual' },
    ]);
    mockPrisma.yieldSource.findMany.mockResolvedValue([
      { id: 'src-1', name: 'Pereira (2017), UFCG', url: 'https://example.com' },
    ]);
    mockPrisma.yieldBasis.findMany
      .mockResolvedValueOnce([{ id: 'den-1', name: 'Peso cru limpo' }])
      .mockResolvedValueOnce([{ id: 'num-1', name: 'Peso após cocção' }]);

    const result = await service.getCatalogMetadata();

    expect(result).toEqual({
      categories: [{ id: 'cat-1', name: 'Aves' }],
      foods: [{ id: 'food-1', name: 'Coxa de frango', categoryIds: ['cat-1'] }],
      methods: [{ id: 'met-1', name: 'Assada' }],
      factorTypes: [{ id: 'type-1', name: 'FCy publicado (PC/PL)' }],
      presentations: [{ id: 'pres-1', name: 'Cadastro manual' }],
      statuses: [{ id: 'st-1', name: 'Cadastro manual' }],
      sources: [
        {
          id: 'src-1',
          name: 'Pereira (2017), UFCG',
          url: 'https://example.com',
        },
      ],
      denominators: [{ id: 'den-1', name: 'Peso cru limpo' }],
      numerators: [{ id: 'num-1', name: 'Peso após cocção' }],
    });
  });
});
