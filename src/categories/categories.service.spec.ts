import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../common/prisma.service';
import { CategoriesService } from './categories.service';

const mockPrisma = { category: { findMany: jest.fn() } };

describe('CategoriesService', () => {
  let service: CategoriesService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategoriesService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get(CategoriesService);
  });

  it('filtra por restaurante e deduplica nomes preservando ordem', async () => {
    mockPrisma.category.findMany.mockResolvedValue([
      { id: 'c1', restaurantId: 'r1', name: ' Bebidas ', isActive: true },
      { id: 'c2', restaurantId: 'r1', name: 'bebidas', isActive: true },
      { id: 'c3', restaurantId: 'r1', name: 'Pizzas', isActive: true },
    ]);

    const result = await service.findAll('r1');

    expect(mockPrisma.category.findMany).toHaveBeenCalledWith({
      where: { restaurantId: 'r1', isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });
    expect(result).toEqual([
      expect.objectContaining({ id: 'c1', name: 'Bebidas' }),
      expect.objectContaining({ id: 'c3', name: 'Pizzas' }),
    ]);
  });
});
