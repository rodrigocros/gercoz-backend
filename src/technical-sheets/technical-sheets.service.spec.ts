import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { LeftoverPolicy, RevisionStatus, Unit } from '@prisma/client';
import { TechnicalSheetsService } from './technical-sheets.service';
import { PrismaService } from '../common/prisma.service';

const sheetFixture = {
  id: 'sheet-1',
  restaurantId: 'rest-1',
  code: 'PROT-001',
  name: 'Peito de frango desfiado',
  commercialName: null,
  category: null,
  sector: 'Cozinha quente',
  productId: null,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const revisionFixture = {
  id: 'rev-1',
  sheetId: 'sheet-1',
  revisionNumber: 1,
  status: RevisionStatus.DRAFT,
  yieldWeight: null,
  yieldUnit: Unit.KG,
  standardPortion: null,
  portionUnit: Unit.G,
  plannedPortions: null,
  leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
  packagingCost: null,
  otherCosts: null,
  changeReason: null,
  notes: null,
  createdBy: 'user-1',
  approvedBy: null,
  approvedAt: null,
  validFrom: null,
  supersededAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockPrisma = {
  technicalSheet: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn(),
  },
  technicalSheetRevision: { update: jest.fn(), findMany: jest.fn() },
  product: { findFirst: jest.fn() },
  $transaction: jest.fn(async (cb: any) => cb(mockPrisma)),
};

describe('TechnicalSheetsService', () => {
  let service: TechnicalSheetsService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TechnicalSheetsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<TechnicalSheetsService>(TechnicalSheetsService);
  });

  describe('create', () => {
    it('grava ficha e revisão 1 DRAFT com createdBy do usuário e restaurantId do token', async () => {
      mockPrisma.technicalSheet.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          ...sheetFixture,
          revisions: [revisionFixture],
          product: null,
        });
      mockPrisma.technicalSheet.create.mockResolvedValue({
        ...sheetFixture,
        revisions: [revisionFixture],
      });
      mockPrisma.technicalSheetRevision.update.mockResolvedValue(
        revisionFixture,
      );

      const result = await service.create(
        {
          code: 'PROT-001',
          name: 'Peito de frango desfiado',
          sector: 'Cozinha quente',
          revision: {
            yieldWeight: 3.6,
            yieldUnit: Unit.KG,
            plannedPortions: 24,
            changeReason: 'Versão inicial',
          },
        },
        'user-1',
        'rest-1',
      );

      expect(mockPrisma.$transaction).toHaveBeenCalled();
      expect(mockPrisma.technicalSheet.findFirst).toHaveBeenCalledWith({
        where: { restaurantId: 'rest-1', code: 'PROT-001' },
      });
      expect(mockPrisma.technicalSheet.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          restaurantId: 'rest-1',
          code: 'PROT-001',
          name: 'Peito de frango desfiado',
          sector: 'Cozinha quente',
          revisions: {
            create: {
              revisionNumber: 1,
              status: RevisionStatus.DRAFT,
              createdBy: 'user-1',
            },
          },
        }),
        include: { revisions: true },
      });
      expect(
        mockPrisma.technicalSheet.create.mock.calls[0][0].data,
      ).not.toHaveProperty('revision');
      expect(mockPrisma.technicalSheetRevision.update).toHaveBeenCalledWith({
        where: { id: 'rev-1' },
        data: {
          yieldWeight: 3.6,
          yieldUnit: Unit.KG,
          plannedPortions: 24,
          changeReason: 'Versão inicial',
        },
      });
      expect(result).toEqual(
        expect.objectContaining({
          id: 'sheet-1',
          revisions: [revisionFixture],
        }),
      );
    });

    it('lança ConflictException quando o code já existe no restaurante', async () => {
      mockPrisma.technicalSheet.findFirst.mockResolvedValue({
        id: 'sheet-existente',
      });

      await expect(
        service.create(
          { code: 'PROT-001', name: 'Outra ficha', revision: {} },
          'user-1',
          'rest-1',
        ),
      ).rejects.toThrow(
        new ConflictException('Já existe uma ficha com este código'),
      );

      expect(mockPrisma.technicalSheet.create).not.toHaveBeenCalled();
      expect(mockPrisma.$transaction).toHaveBeenCalled();
    });

    it('valida productId do restaurante antes de criar', async () => {
      mockPrisma.technicalSheet.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          ...sheetFixture,
          productId: 'prod-1',
          revisions: [],
          product: null,
        });
      mockPrisma.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        restaurantId: 'rest-1',
      });
      mockPrisma.technicalSheet.create.mockResolvedValue({
        ...sheetFixture,
        productId: 'prod-1',
        revisions: [revisionFixture],
      });

      await service.create(
        {
          code: 'PROT-001',
          name: 'Peito de frango desfiado',
          productId: 'prod-1',
          revision: {},
        },
        'user-1',
        'rest-1',
      );

      expect(mockPrisma.product.findFirst).toHaveBeenCalledWith({
        where: { id: 'prod-1', restaurantId: 'rest-1' },
      });
      expect(mockPrisma.technicalSheet.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            productId: 'prod-1',
            restaurantId: 'rest-1',
          }),
        }),
      );
    });

    it('lança NotFoundException quando productId é de outro restaurante', async () => {
      mockPrisma.technicalSheet.findFirst.mockResolvedValueOnce(null);
      mockPrisma.product.findFirst.mockResolvedValue(null);

      await expect(
        service.create(
          {
            code: 'PROT-001',
            name: 'Peito de frango desfiado',
            productId: 'prod-x',
            revision: {},
          },
          'user-1',
          'rest-1',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(mockPrisma.technicalSheet.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('filtra restaurante e nome, ordena por name e devolve latestRevision', async () => {
      mockPrisma.technicalSheet.findMany.mockResolvedValue([
        {
          ...sheetFixture,
          revisions: [{ ...revisionFixture, revisionNumber: 3 }],
        },
      ]);

      const result = await service.findAll({ name: 'frango' }, 'rest-1');

      expect(mockPrisma.technicalSheet.findMany).toHaveBeenCalledWith({
        where: {
          restaurantId: 'rest-1',
          archivedAt: null,
          name: { contains: 'frango', mode: 'insensitive' },
        },
        orderBy: { name: 'asc' },
        include: {
          revisions: { orderBy: { revisionNumber: 'desc' }, take: 1 },
        },
      });
      expect(result[0].latestRevision.revisionNumber).toBe(3);
      expect(result[0]).not.toHaveProperty('revisions');
    });

    it('filtra isActive apenas quando informado', async () => {
      mockPrisma.technicalSheet.findMany.mockResolvedValue([]);

      await service.findAll({ isActive: false }, 'rest-1');

      expect(mockPrisma.technicalSheet.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { restaurantId: 'rest-1', archivedAt: null, isActive: false },
        }),
      );
    });

    it('devolve latestRevision null quando a ficha não tem revisões', async () => {
      mockPrisma.technicalSheet.findMany.mockResolvedValue([
        { ...sheetFixture, revisions: [] },
      ]);

      const result = await service.findAll({}, 'rest-1');

      expect(result[0].latestRevision).toBeNull();
    });
  });

  describe('findApprovedRevisions', () => {
    it('lista revisões aprovadas e não supersedidas do restaurante', async () => {
      mockPrisma.technicalSheetRevision.findMany.mockResolvedValue([
        {
          id: 'rev-1',
          revisionNumber: 1,
          sheetId: 'sheet-1',
          sheet: { id: 'sheet-1', code: 'PROT-001', name: 'Peito de frango' },
          yieldWeight: 3.6,
          yieldUnit: 'KG',
          standardPortion: 150,
          portionUnit: 'G',
          plannedPortions: 24,
          leftoverPolicy: 'ALL_TO_PORTIONS',
          approvedAt: new Date('2026-12-12'),
        },
      ]);

      const rows = await service.findApprovedRevisions('rest-1');

      expect(mockPrisma.technicalSheetRevision.findMany).toHaveBeenCalledWith({
        where: {
          status: 'APPROVED',
          supersededAt: null,
          sheet: { restaurantId: 'rest-1', archivedAt: null },
        },
        select: {
          id: true,
          revisionNumber: true,
          sheetId: true,
          sheet: { select: { id: true, code: true, name: true } },
          yieldWeight: true,
          yieldUnit: true,
          yieldMode: true,
          standardPortion: true,
          portionUnit: true,
          plannedPortions: true,
          leftoverPolicy: true,
          approvedAt: true,
        },
        orderBy: [{ sheet: { name: 'asc' } }, { revisionNumber: 'desc' }],
      });
      expect(rows[0].id).toBe('rev-1');
    });

    it('devolve lista vazia quando não há revisão aprovada', async () => {
      mockPrisma.technicalSheetRevision.findMany.mockResolvedValue([]);
      await expect(service.findApprovedRevisions('rest-1')).resolves.toEqual(
        [],
      );
    });
  });

  describe('findOne', () => {
    it('busca por id e restaurante incluindo revisões e produto', async () => {
      mockPrisma.technicalSheet.findFirst.mockResolvedValue({
        ...sheetFixture,
        revisions: [revisionFixture],
        product: null,
      });

      const result = await service.findOne('sheet-1', 'rest-1');

      expect(mockPrisma.technicalSheet.findFirst).toHaveBeenCalledWith({
        where: { id: 'sheet-1', restaurantId: 'rest-1' },
        include: {
          revisions: {
            orderBy: { revisionNumber: 'desc' },
            include: {
              items: {
                orderBy: { sortOrder: 'asc' },
                include: {
                  ingredient: true,
                  subrecipeRevision: {
                    include: {
                      sheet: { select: { id: true, code: true, name: true } },
                    },
                  },
                  factor: true,
                  fcoFactor: true,
                },
              },
              steps: { orderBy: { sortOrder: 'asc' } },
              allergens: true,
            },
          },
          product: true,
        },
      });
      expect(result.id).toBe('sheet-1');
    });

    it('lança NotFoundException quando a ficha não existe', async () => {
      mockPrisma.technicalSheet.findFirst.mockResolvedValue(null);

      await expect(service.findOne('bad-id', 'rest-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('não encontra ficha de outro restaurante', async () => {
      mockPrisma.technicalSheet.findFirst.mockResolvedValue(null);

      await expect(service.findOne('sheet-1', 'rest-2')).rejects.toThrow(
        NotFoundException,
      );

      expect(mockPrisma.technicalSheet.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'sheet-1', restaurantId: 'rest-2' },
        }),
      );
    });
  });

  describe('update', () => {
    it('atualiza o cabeçalho com updateMany escopado e re-lê a ficha', async () => {
      mockPrisma.technicalSheet.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.technicalSheet.findFirst.mockResolvedValue({
        ...sheetFixture,
        name: 'Novo nome',
        revisions: [revisionFixture],
        product: null,
      });

      const result = await service.update(
        'sheet-1',
        { name: 'Novo nome' },
        'rest-1',
      );

      expect(mockPrisma.technicalSheet.updateMany).toHaveBeenCalledWith({
        where: { id: 'sheet-1', restaurantId: 'rest-1' },
        data: { name: 'Novo nome' },
      });
      expect(mockPrisma.technicalSheet.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'sheet-1', restaurantId: 'rest-1' },
        }),
      );
      expect(result.name).toBe('Novo nome');
    });

    it('lança NotFoundException quando updateMany não encontra a ficha', async () => {
      mockPrisma.technicalSheet.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.update('bad-id', { name: 'X' }, 'rest-1'),
      ).rejects.toThrow(NotFoundException);
      expect(mockPrisma.technicalSheet.findFirst).not.toHaveBeenCalled();
    });

    it('lança ConflictException ao trocar para um code já usado no restaurante', async () => {
      mockPrisma.technicalSheet.findFirst.mockResolvedValue({ id: 'sheet-2' });

      await expect(
        service.update('sheet-1', { code: 'DUP' }, 'rest-1'),
      ).rejects.toThrow(ConflictException);

      expect(mockPrisma.technicalSheet.findFirst).toHaveBeenCalledWith({
        where: { restaurantId: 'rest-1', code: 'DUP', id: { not: 'sheet-1' } },
      });
      expect(mockPrisma.technicalSheet.updateMany).not.toHaveBeenCalled();
    });

    it('valida productId do restaurante ao vincular', async () => {
      mockPrisma.product.findFirst.mockResolvedValue(null);

      await expect(
        service.update('sheet-1', { productId: 'prod-x' }, 'rest-1'),
      ).rejects.toThrow(NotFoundException);

      expect(mockPrisma.technicalSheet.updateMany).not.toHaveBeenCalled();
    });

    it('normaliza productId vazio para null sem validar produto', async () => {
      mockPrisma.technicalSheet.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.technicalSheet.findFirst.mockResolvedValue({
        ...sheetFixture,
        revisions: [],
        product: null,
      });

      await service.update('sheet-1', { productId: '' }, 'rest-1');

      expect(mockPrisma.product.findFirst).not.toHaveBeenCalled();
      expect(mockPrisma.technicalSheet.updateMany).toHaveBeenCalledWith({
        where: { id: 'sheet-1', restaurantId: 'rest-1' },
        data: { productId: null },
      });
    });
  });

  describe('deactivate', () => {
    it('desativa a ficha com isActive false, sem apagar', async () => {
      mockPrisma.technicalSheet.updateMany.mockResolvedValue({ count: 1 });

      await service.deactivate('sheet-1', 'rest-1');

      expect(mockPrisma.technicalSheet.updateMany).toHaveBeenCalledWith({
        where: { id: 'sheet-1', restaurantId: 'rest-1' },
        data: { isActive: false },
      });
    });

    it('lança NotFoundException quando não encontra a ficha do restaurante', async () => {
      mockPrisma.technicalSheet.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.deactivate('sheet-1', 'rest-2')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
