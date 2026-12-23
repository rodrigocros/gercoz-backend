import { Test, TestingModule } from '@nestjs/testing';
import { SuppliersService } from './suppliers.service';
import { PrismaService } from '../common/prisma.service';
import { ConflictException, NotFoundException } from '@nestjs/common';

const existingSupplier = {
  id: 'sup-1',
  restaurantId: 'rest-1',
  name: 'Distribuidora ABC',
  contactName: 'João',
  phone: null,
  email: null,
  document: null,
  zipCode: null,
  address: 'Rua X',
  addressNumber: null,
  complement: null,
  neighborhood: null,
  city: 'São Paulo',
  state: 'SP',
  country: 'Brasil',
  notes: null,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockPrisma = {
  supplier: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
};

describe('SuppliersService', () => {
  let service: SuppliersService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SuppliersService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<SuppliersService>(SuppliersService);
  });

  describe('findAll', () => {
    it('escopa findAll ao restaurante e filtra por nome/inativos', async () => {
      mockPrisma.supplier.findMany.mockResolvedValue([]);
      await service.findAll({ isActive: true, name: 'ABC' }, 'rest-1');
      expect(mockPrisma.supplier.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            restaurantId: 'rest-1',
            archivedAt: null,
            isActive: true,
            name: { contains: 'ABC', mode: 'insensitive' },
          },
          orderBy: { name: 'asc' },
        }),
      );
    });
  });

  describe('create', () => {
    it('cria fornecedor com restaurantId do chamador', async () => {
      mockPrisma.supplier.create.mockResolvedValue({ ...existingSupplier });
      await service.create(
        {
          name: 'Distribuidora ABC',
          contactName: 'João',
          address: 'Rua X',
          city: 'São Paulo',
          state: 'SP',
          country: 'Brasil',
        },
        'rest-1',
      );
      expect(mockPrisma.supplier.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ restaurantId: 'rest-1' }),
      });
    });

    it('lança ConflictException ao duplicar nome', async () => {
      mockPrisma.supplier.create.mockRejectedValue({ code: 'P2002' });
      await expect(
        service.create(
          {
            name: 'Distribuidora ABC',
            contactName: 'João',
            address: 'Rua X',
            city: 'São Paulo',
            state: 'SP',
            country: 'Brasil',
          },
          'rest-1',
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('update', () => {
    it('lança NotFoundException ao editar fornecedor de outro restaurante', async () => {
      mockPrisma.supplier.findFirst.mockResolvedValue(null);
      await expect(
        service.update('sup-1', { name: 'Outro' }, 'rest-other'),
      ).rejects.toThrow(NotFoundException);
      expect(mockPrisma.supplier.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('desativa em vez de excluir (isActive: false)', async () => {
      mockPrisma.supplier.findFirst.mockResolvedValue(existingSupplier);
      mockPrisma.supplier.update.mockResolvedValue({
        ...existingSupplier,
        isActive: false,
      });
      await service.remove('sup-1', 'rest-1');
      expect(mockPrisma.supplier.update).toHaveBeenCalledWith({
        where: { id: 'sup-1' },
        data: { isActive: false },
      });
    });

    it('lança NotFoundException ao remover fornecedor de outro restaurante', async () => {
      mockPrisma.supplier.findFirst.mockResolvedValue(null);
      await expect(service.remove('sup-1', 'rest-other')).rejects.toThrow(
        NotFoundException,
      );
      expect(mockPrisma.supplier.update).not.toHaveBeenCalled();
    });
  });
});
