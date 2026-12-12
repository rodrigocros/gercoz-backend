import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  FactorKind,
  FactorStatus,
  LeftoverPolicy,
  MeasurementBase,
  RevisionStatus,
  SheetItemKind,
  Unit,
} from '@prisma/client';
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
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
};

const itemFixture = {
  id: 'item-1',
  revisionId: 'rev-2',
  sortOrder: 0,
  kind: SheetItemKind.INGREDIENT,
  ingredientId: 'ing-1',
  subrecipeRevisionId: null,
  base: MeasurementBase.PB,
  quantity: 2,
  unit: Unit.KG,
  fc: null,
  fco: null,
  factorId: 'factor-fc',
  fcoFactorId: 'factor-fco',
  factorSource: 'FACTOR',
  notes: null,
};

const stepFixture = {
  id: 'step-1',
  revisionId: 'rev-2',
  sortOrder: 0,
  procedure: 'Cozinhar em água fervente',
  parameter: null,
  controlPoint: null,
  criterion: null,
  responsible: null,
  equipment: null,
  notes: null,
};

const allergenFixture = {
  id: 'allergen-1',
  revisionId: 'rev-2',
  name: 'Glúten',
  sourceItemId: null,
  crossContaminationRisk: false,
  notes: null,
};

const revisionFixture = {
  id: 'rev-2',
  sheetId: 'sheet-1',
  revisionNumber: 2,
  status: RevisionStatus.APPROVED,
  yieldWeight: 3.6,
  yieldUnit: Unit.KG,
  standardPortion: 150,
  portionUnit: Unit.G,
  plannedPortions: 24,
  leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
  packagingCost: null,
  otherCosts: null,
  changeReason: 'Versão inicial',
  notes: 'Manter sob refrigeração',
  createdBy: 'user-1',
  approvedBy: 'user-1',
  approvedAt: new Date('2026-01-02'),
  validFrom: new Date('2026-01-02'),
  supersededAt: null,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-02'),
};

const detailedRevision = {
  ...revisionFixture,
  items: [itemFixture],
  steps: [stepFixture],
  allergens: [allergenFixture],
};

const draftFixture = {
  ...revisionFixture,
  id: 'rev-1',
  revisionNumber: 1,
  status: RevisionStatus.DRAFT,
  approvedBy: null,
  approvedAt: null,
  validFrom: null,
};

const mockPrisma = {
  technicalSheet: { findFirst: jest.fn() },
  technicalSheetRevision: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    aggregate: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  sheetItem: {
    findMany: jest.fn(),
    createMany: jest.fn(),
    deleteMany: jest.fn(),
  },
  sheetStep: { createMany: jest.fn(), deleteMany: jest.fn() },
  sheetAllergen: { createMany: jest.fn(), deleteMany: jest.fn() },
  ingredient: { findFirst: jest.fn() },
  yieldFactor: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
  },
  $transaction: jest.fn(),
};

describe('TechnicalSheetsService — revisões', () => {
  let service: TechnicalSheetsService;

  beforeEach(async () => {
    jest.resetAllMocks();
    mockPrisma.$transaction.mockImplementation(async (cb: any) =>
      cb(mockPrisma),
    );
    // Caminho de gravação sempre checa ciclos ao final do replace.
    mockPrisma.sheetItem.findMany.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TechnicalSheetsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<TechnicalSheetsService>(TechnicalSheetsService);
  });

  describe('listRevisions', () => {
    it('lista as revisões da ficha do restaurante em ordem decrescente', async () => {
      mockPrisma.technicalSheet.findFirst.mockResolvedValue(sheetFixture);
      mockPrisma.technicalSheetRevision.findMany.mockResolvedValue([
        detailedRevision,
      ]);

      const result = await service.listRevisions('sheet-1', 'rest-1');

      expect(mockPrisma.technicalSheet.findFirst).toHaveBeenCalledWith({
        where: { id: 'sheet-1', restaurantId: 'rest-1' },
        select: { id: true },
      });
      expect(mockPrisma.technicalSheetRevision.findMany).toHaveBeenCalledWith({
        where: { sheetId: 'sheet-1' },
        orderBy: { revisionNumber: 'desc' },
      });
      expect(result).toHaveLength(1);
    });

    it('não lista revisões de ficha de outro restaurante', async () => {
      mockPrisma.technicalSheet.findFirst.mockResolvedValue(null);

      await expect(service.listRevisions('sheet-1', 'rest-2')).rejects.toThrow(
        NotFoundException,
      );

      expect(mockPrisma.technicalSheetRevision.findMany).not.toHaveBeenCalled();
    });
  });

  describe('createRevision', () => {
    it('copia a última aprovada para um novo DRAFT sem metadados de aprovação', async () => {
      mockPrisma.technicalSheet.findFirst.mockResolvedValue(sheetFixture);
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(detailedRevision)
        .mockResolvedValueOnce({
          ...draftFixture,
          id: 'rev-3',
          revisionNumber: 3,
          items: [itemFixture],
          steps: [stepFixture],
          allergens: [allergenFixture],
        });
      mockPrisma.technicalSheetRevision.create.mockResolvedValue({
        id: 'rev-3',
      });
      mockPrisma.technicalSheetRevision.aggregate.mockResolvedValue({
        _max: { revisionNumber: 2 },
      });
      mockPrisma.technicalSheetRevision.update.mockResolvedValue({
        id: 'rev-3',
      });

      const result = await service.createRevision(
        'sheet-1',
        { changeReason: 'Ajuste de rendimento' },
        'user-2',
        'rest-1',
      );

      expect(
        mockPrisma.technicalSheetRevision.findFirst,
      ).toHaveBeenNthCalledWith(1, {
        where: { sheetId: 'sheet-1', status: RevisionStatus.APPROVED },
        orderBy: { revisionNumber: 'desc' },
        include: {
          items: { orderBy: { sortOrder: 'asc' } },
          steps: { orderBy: { sortOrder: 'asc' } },
          allergens: true,
        },
      });

      const data =
        mockPrisma.technicalSheetRevision.create.mock.calls[0][0].data;
      expect(mockPrisma.technicalSheetRevision.aggregate).toHaveBeenCalledWith({
        where: { sheetId: 'sheet-1' },
        _max: { revisionNumber: true },
      });
      expect(data).toEqual(
        expect.objectContaining({
          sheetId: 'sheet-1',
          revisionNumber: 3,
          status: RevisionStatus.DRAFT,
          createdBy: 'user-2',
          yieldWeight: 3.6,
          yieldUnit: Unit.KG,
          standardPortion: 150,
          portionUnit: Unit.G,
          plannedPortions: 24,
          leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
          notes: 'Manter sob refrigeração',
        }),
      );
      expect(data).not.toHaveProperty('approvedAt');
      expect(data).not.toHaveProperty('approvedBy');
      expect(data).not.toHaveProperty('supersededAt');
      expect(data).not.toHaveProperty('validFrom');

      expect(data.items.create).toEqual([
        expect.objectContaining({
          sortOrder: 0,
          kind: SheetItemKind.INGREDIENT,
          ingredientId: 'ing-1',
          base: MeasurementBase.PB,
          quantity: 2,
          unit: Unit.KG,
        }),
      ]);
      expect(data.items.create[0]).not.toHaveProperty('id');
      expect(data.items.create[0]).not.toHaveProperty('revisionId');
      expect(data.items.create[0]).toEqual(
        expect.objectContaining({
          factorId: 'factor-fc',
          fcoFactorId: 'factor-fco',
          factorSource: 'FACTOR',
        }),
      );
      expect(data.steps.create).toEqual([
        expect.objectContaining({ procedure: 'Cozinhar em água fervente' }),
      ]);
      expect(data.allergens.create).toEqual([
        expect.objectContaining({ name: 'Glúten' }),
      ]);

      expect(mockPrisma.technicalSheetRevision.update).toHaveBeenCalledWith({
        where: { id: 'rev-3' },
        data: { changeReason: 'Ajuste de rendimento' },
      });
      expect(result).toEqual(expect.objectContaining({ id: 'rev-3' }));
    });

    it('numera a partir do maior revisionNumber da ficha mesmo com um DRAFT aberto', async () => {
      // Ficha já tem v1 APPROVED e v2 DRAFT (rascunho não aprovado).
      // Um novo POST deve gerar v3, ainda copiando o conteúdo da v1.
      mockPrisma.technicalSheet.findFirst.mockResolvedValue(sheetFixture);
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce({
          ...detailedRevision,
          id: 'rev-1',
          revisionNumber: 1,
        })
        .mockResolvedValueOnce({
          ...draftFixture,
          id: 'rev-3',
          revisionNumber: 3,
          items: [itemFixture],
          steps: [stepFixture],
          allergens: [allergenFixture],
        });
      mockPrisma.technicalSheetRevision.aggregate.mockResolvedValue({
        _max: { revisionNumber: 2 },
      });
      mockPrisma.technicalSheetRevision.create.mockResolvedValue({
        id: 'rev-3',
        revisionNumber: 3,
      });

      const result = await service.createRevision(
        'sheet-1',
        {},
        'user-2',
        'rest-1',
      );

      expect(mockPrisma.technicalSheetRevision.aggregate).toHaveBeenCalledWith({
        where: { sheetId: 'sheet-1' },
        _max: { revisionNumber: true },
      });
      const data =
        mockPrisma.technicalSheetRevision.create.mock.calls[0][0].data;
      expect(data.revisionNumber).toBe(3);
      expect(data.changeReason).toBe('Versão inicial');
      expect(data.items.create).toEqual([
        expect.objectContaining({
          ingredientId: 'ing-1',
          quantity: 2,
          unit: Unit.KG,
        }),
      ]);
      expect(result).toEqual(
        expect.objectContaining({ id: 'rev-3', revisionNumber: 3 }),
      );
    });

    it('lança ConflictException quando não há revisão aprovada para copiar', async () => {
      mockPrisma.technicalSheet.findFirst.mockResolvedValue(sheetFixture);
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(null);

      await expect(
        service.createRevision('sheet-1', {}, 'user-2', 'rest-1'),
      ).rejects.toThrow(ConflictException);

      expect(mockPrisma.technicalSheetRevision.create).not.toHaveBeenCalled();
    });

    it('lança NotFoundException quando a ficha é de outro restaurante', async () => {
      mockPrisma.technicalSheet.findFirst.mockResolvedValue(null);

      await expect(
        service.createRevision('sheet-1', {}, 'user-2', 'rest-2'),
      ).rejects.toThrow(NotFoundException);

      expect(
        mockPrisma.technicalSheetRevision.findFirst,
      ).not.toHaveBeenCalled();
    });
  });

  describe('updateRevision', () => {
    it('lança ConflictException em revisão aprovada antes de qualquer escrita', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
        revisionFixture,
      );

      await expect(
        service.updateRevision(
          'sheet-1',
          'rev-2',
          { notes: 'Tentativa de edição' },
          'rest-1',
        ),
      ).rejects.toThrow(ConflictException);

      expect(mockPrisma.sheetItem.deleteMany).not.toHaveBeenCalled();
      expect(mockPrisma.sheetItem.createMany).not.toHaveBeenCalled();
      expect(mockPrisma.sheetItem.findMany).not.toHaveBeenCalled();
      expect(mockPrisma.sheetStep.deleteMany).not.toHaveBeenCalled();
      expect(mockPrisma.sheetStep.createMany).not.toHaveBeenCalled();
      expect(mockPrisma.sheetAllergen.deleteMany).not.toHaveBeenCalled();
      expect(mockPrisma.sheetAllergen.createMany).not.toHaveBeenCalled();
      expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalled();
    });

    it('substitui o conjunto de itens no DRAFT com deleteMany + createMany', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(draftFixture)
        .mockResolvedValueOnce({
          ...draftFixture,
          items: [itemFixture],
          steps: [],
          allergens: [],
        });
      mockPrisma.ingredient.findFirst.mockResolvedValue({
        id: 'ing-1',
        restaurantId: 'rest-1',
        unit: Unit.G,
      });
      mockPrisma.sheetItem.findMany.mockResolvedValue([]);
      mockPrisma.technicalSheetRevision.update.mockResolvedValue(draftFixture);

      const result = await service.updateRevision(
        'sheet-1',
        'rev-1',
        {
          yieldWeight: 2,
          items: [
            {
              kind: SheetItemKind.INGREDIENT,
              ingredientId: 'ing-1',
              base: MeasurementBase.PL,
              quantity: 500,
              unit: Unit.G,
            },
          ],
        },
        'rest-1',
      );

      expect(
        mockPrisma.technicalSheetRevision.findFirst,
      ).toHaveBeenNthCalledWith(1, {
        where: {
          id: 'rev-1',
          sheetId: 'sheet-1',
          sheet: { restaurantId: 'rest-1' },
        },
      });
      expect(mockPrisma.technicalSheetRevision.update).toHaveBeenCalledWith({
        where: { id: 'rev-1' },
        data: { yieldWeight: 2 },
      });
      expect(mockPrisma.sheetItem.deleteMany).toHaveBeenCalledWith({
        where: { revisionId: 'rev-1' },
      });
      expect(mockPrisma.sheetItem.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            revisionId: 'rev-1',
            sortOrder: 0,
            kind: SheetItemKind.INGREDIENT,
            ingredientId: 'ing-1',
            base: MeasurementBase.PL,
            quantity: 500,
            unit: Unit.G,
          }),
        ],
      });
      expect(result).toEqual(expect.objectContaining({ id: 'rev-1' }));
    });

    it('ignora items quando o conteúdo não traz a chave', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(draftFixture)
        .mockResolvedValueOnce(draftFixture);
      mockPrisma.technicalSheetRevision.update.mockResolvedValue(draftFixture);

      await service.updateRevision(
        'sheet-1',
        'rev-1',
        { notes: 'Só nota' },
        'rest-1',
      );

      expect(mockPrisma.technicalSheetRevision.update).toHaveBeenCalledWith({
        where: { id: 'rev-1' },
        data: { notes: 'Só nota' },
      });
      expect(mockPrisma.sheetItem.deleteMany).not.toHaveBeenCalled();
      expect(mockPrisma.sheetItem.createMany).not.toHaveBeenCalled();
      expect(mockPrisma.sheetItem.findMany).not.toHaveBeenCalled();
    });

    it('lança NotFoundException para revisão de outro restaurante', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(null);

      await expect(
        service.updateRevision('sheet-1', 'rev-x', { notes: 'X' }, 'rest-2'),
      ).rejects.toThrow(NotFoundException);
    });

    it('preenche FC e FCo de fatores aprovados vigentes do insumo', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(draftFixture)
        .mockResolvedValueOnce(detailedRevision);
      mockPrisma.ingredient.findFirst.mockResolvedValue({
        id: 'ing-1',
        restaurantId: 'rest-1',
        unit: Unit.KG,
        costPrice: 5.5,
      });
      mockPrisma.yieldFactor.findFirst
        .mockResolvedValueOnce({
          id: 'factor-fc',
          restaurantId: 'rest-1',
          ingredientId: 'ing-1',
          kind: FactorKind.FC,
          value: 1.1,
          status: FactorStatus.APPROVED,
          validFrom: null,
          validTo: null,
        })
        .mockResolvedValueOnce({
          id: 'factor-fco',
          restaurantId: 'rest-1',
          ingredientId: 'ing-1',
          kind: FactorKind.FCO,
          value: 0.72,
          status: FactorStatus.APPROVED,
          validFrom: null,
          validTo: null,
        });

      await service.updateRevision(
        'sheet-1',
        'rev-1',
        {
          items: [
            {
              kind: SheetItemKind.INGREDIENT,
              ingredientId: 'ing-1',
              base: MeasurementBase.PC,
              quantity: 1,
              unit: Unit.KG,
            },
          ],
        },
        'rest-1',
      );

      const data = mockPrisma.sheetItem.createMany.mock.calls[0][0].data;
      expect(data[0]).toEqual(
        expect.objectContaining({
          fc: 1.1,
          fco: 0.72,
          factorId: 'factor-fc',
          fcoFactorId: 'factor-fco',
          factorSource: 'FACTOR',
        }),
      );

      const [fcLookup, fcoLookup] = mockPrisma.yieldFactor.findFirst.mock.calls;
      expect(fcLookup[0]).toEqual({
        where: {
          restaurantId: 'rest-1',
          ingredientId: 'ing-1',
          status: FactorStatus.APPROVED,
          kind: FactorKind.FC,
          AND: [
            {
              OR: [
                { validFrom: null },
                { validFrom: { lte: expect.any(Date) } },
              ],
            },
            {
              OR: [{ validTo: null }, { validTo: { gte: expect.any(Date) } }],
            },
          ],
        },
        orderBy: [{ approvedAt: 'desc' }, { createdAt: 'desc' }],
      });
      expect(fcoLookup[0]).toEqual({
        where: {
          restaurantId: 'rest-1',
          ingredientId: 'ing-1',
          status: FactorStatus.APPROVED,
          kind: FactorKind.FCO,
          AND: [
            {
              OR: [
                { validFrom: null },
                { validFrom: { lte: expect.any(Date) } },
              ],
            },
            {
              OR: [{ validTo: null }, { validTo: { gte: expect.any(Date) } }],
            },
          ],
        },
        orderBy: [{ approvedAt: 'desc' }, { createdAt: 'desc' }],
      });
    });

    it('preserva FC/FCo manuais e não consulta fator', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(draftFixture)
        .mockResolvedValueOnce(detailedRevision);
      mockPrisma.ingredient.findFirst.mockResolvedValue({
        id: 'ing-1',
        restaurantId: 'rest-1',
        unit: Unit.KG,
        costPrice: 5.5,
      });

      await service.updateRevision(
        'sheet-1',
        'rev-1',
        {
          items: [
            {
              kind: SheetItemKind.INGREDIENT,
              ingredientId: 'ing-1',
              base: MeasurementBase.PC,
              quantity: 1,
              unit: Unit.KG,
              fc: 1.2,
              fco: 0.8,
            },
          ],
        },
        'rest-1',
      );

      expect(mockPrisma.yieldFactor.findFirst).not.toHaveBeenCalled();
      const data = mockPrisma.sheetItem.createMany.mock.calls[0][0].data;
      expect(data[0]).toEqual(
        expect.objectContaining({
          fc: 1.2,
          fco: 0.8,
          factorId: null,
          fcoFactorId: null,
          factorSource: 'MANUAL',
        }),
      );
    });

    it('não inventa fator para item sem fator aprovado', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(draftFixture)
        .mockResolvedValueOnce(detailedRevision);
      mockPrisma.ingredient.findFirst.mockResolvedValue({
        id: 'ing-1',
        restaurantId: 'rest-1',
        unit: Unit.KG,
        costPrice: 5.5,
      });
      mockPrisma.yieldFactor.findFirst.mockResolvedValue(null);

      await service.updateRevision(
        'sheet-1',
        'rev-1',
        {
          items: [
            {
              kind: SheetItemKind.INGREDIENT,
              ingredientId: 'ing-1',
              base: MeasurementBase.PL,
              quantity: 1,
              unit: Unit.KG,
            },
          ],
        },
        'rest-1',
      );

      const data = mockPrisma.sheetItem.createMany.mock.calls[0][0].data;
      expect(data[0]).toEqual(
        expect.objectContaining({
          fc: null,
          fco: null,
          factorId: null,
          factorSource: null,
        }),
      );
    });

    it('recusa fator explícito de tipo diferente do campo', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValueOnce(
        draftFixture,
      );
      mockPrisma.ingredient.findFirst.mockResolvedValue({
        id: 'ing-1',
        restaurantId: 'rest-1',
        unit: Unit.KG,
        costPrice: 5.5,
      });
      mockPrisma.yieldFactor.findFirst.mockResolvedValue({
        id: 'factor-fco',
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        kind: FactorKind.FCO,
        value: 0.72,
        status: FactorStatus.APPROVED,
        validFrom: null,
        validTo: null,
      });

      await expect(
        service.updateRevision(
          'sheet-1',
          'rev-1',
          {
            items: [
              {
                kind: SheetItemKind.INGREDIENT,
                ingredientId: 'ing-1',
                base: MeasurementBase.PL,
                quantity: 1,
                unit: Unit.KG,
                factorId: 'factor-fco',
              },
            ],
          },
          'rest-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('recusa fator explícito com validFrom no futuro', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValueOnce(
        draftFixture,
      );
      mockPrisma.ingredient.findFirst.mockResolvedValue({
        id: 'ing-1',
        restaurantId: 'rest-1',
        unit: Unit.KG,
        costPrice: 5.5,
      });
      mockPrisma.yieldFactor.findFirst.mockResolvedValue({
        id: 'factor-fc',
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        kind: FactorKind.FC,
        value: 1.1,
        status: FactorStatus.APPROVED,
        validFrom: new Date('2999-01-01'),
        validTo: null,
      });

      await expect(
        service.updateRevision(
          'sheet-1',
          'rev-1',
          {
            items: [
              {
                kind: SheetItemKind.INGREDIENT,
                ingredientId: 'ing-1',
                base: MeasurementBase.PB,
                quantity: 1,
                unit: Unit.KG,
                factorId: 'factor-fc',
              },
            ],
          },
          'rest-1',
        ),
      ).rejects.toThrow(new BadRequestException('Fator fora de vigência'));

      expect(mockPrisma.sheetItem.createMany).not.toHaveBeenCalled();
      expect(mockPrisma.yieldFactor.update).not.toHaveBeenCalled();
    });

    it('recusa fator explícito com validTo no passado', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValueOnce(
        draftFixture,
      );
      mockPrisma.ingredient.findFirst.mockResolvedValue({
        id: 'ing-1',
        restaurantId: 'rest-1',
        unit: Unit.KG,
        costPrice: 5.5,
      });
      mockPrisma.yieldFactor.findFirst.mockResolvedValue({
        id: 'factor-fc',
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        kind: FactorKind.FC,
        value: 1.1,
        status: FactorStatus.APPROVED,
        validFrom: null,
        validTo: new Date('2020-01-01'),
      });

      await expect(
        service.updateRevision(
          'sheet-1',
          'rev-1',
          {
            items: [
              {
                kind: SheetItemKind.INGREDIENT,
                ingredientId: 'ing-1',
                base: MeasurementBase.PB,
                quantity: 1,
                unit: Unit.KG,
                factorId: 'factor-fc',
              },
            ],
          },
          'rest-1',
        ),
      ).rejects.toThrow(new BadRequestException('Fator fora de vigência'));

      expect(mockPrisma.sheetItem.createMany).not.toHaveBeenCalled();
      expect(mockPrisma.yieldFactor.update).not.toHaveBeenCalled();
    });
  });

  describe('validação de itens', () => {
    const subrecipeItem = {
      kind: SheetItemKind.SUBRECIPE,
      subrecipeRevisionId: 'rev-b',
      base: MeasurementBase.PL,
      quantity: 1,
      unit: Unit.KG,
    };

    it('lança NotFoundException quando a subreceita é de outro restaurante', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(draftFixture)
        .mockResolvedValueOnce(null);

      await expect(
        service.updateRevision(
          'sheet-1',
          'rev-1',
          { items: [subrecipeItem] },
          'rest-1',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(
        mockPrisma.technicalSheetRevision.findFirst,
      ).toHaveBeenNthCalledWith(2, {
        where: { id: 'rev-b', sheet: { restaurantId: 'rest-1' } },
      });
      expect(mockPrisma.sheetItem.createMany).not.toHaveBeenCalled();
    });

    it('lança BadRequestException quando a subreceita não está aprovada', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(draftFixture)
        .mockResolvedValueOnce({
          id: 'rev-b',
          status: RevisionStatus.DRAFT,
          yieldUnit: Unit.KG,
        });

      await expect(
        service.updateRevision(
          'sheet-1',
          'rev-1',
          { items: [subrecipeItem] },
          'rest-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('recusa fator explícito em item de subreceita', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(draftFixture)
        .mockResolvedValueOnce({
          id: 'rev-b',
          status: RevisionStatus.APPROVED,
          yieldUnit: Unit.KG,
        });

      await expect(
        service.updateRevision(
          'sheet-1',
          'rev-1',
          { items: [{ ...subrecipeItem, factorId: 'factor-fc' }] },
          'rest-1',
        ),
      ).rejects.toThrow(
        new BadRequestException('Item de subreceita não aceita fator'),
      );

      expect(mockPrisma.sheetItem.createMany).not.toHaveBeenCalled();
    });

    it('lança BadRequestException quando a unidade do item é incompatível com o insumo', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValueOnce(
        draftFixture,
      );
      mockPrisma.ingredient.findFirst.mockResolvedValue({
        id: 'ing-1',
        restaurantId: 'rest-1',
        unit: Unit.UN,
      });

      await expect(
        service.updateRevision(
          'sheet-1',
          'rev-1',
          {
            items: [
              {
                kind: SheetItemKind.INGREDIENT,
                ingredientId: 'ing-1',
                base: MeasurementBase.PB,
                quantity: 1,
                unit: Unit.KG,
              },
            ],
          },
          'rest-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('lança NotFoundException quando o insumo não existe no restaurante', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValueOnce(
        draftFixture,
      );
      mockPrisma.ingredient.findFirst.mockResolvedValue(null);

      await expect(
        service.updateRevision(
          'sheet-1',
          'rev-1',
          {
            items: [
              {
                kind: SheetItemKind.INGREDIENT,
                ingredientId: 'ing-x',
                base: MeasurementBase.PB,
                quantity: 1,
                unit: Unit.KG,
              },
            ],
          },
          'rest-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('lança BadRequestException quando a subreceita cria ciclo', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(draftFixture)
        .mockResolvedValueOnce({
          id: 'rev-b',
          status: RevisionStatus.APPROVED,
          yieldUnit: Unit.KG,
        });
      mockPrisma.sheetItem.findMany
        .mockResolvedValueOnce([{ subrecipeRevisionId: 'rev-b' }])
        .mockResolvedValueOnce([{ subrecipeRevisionId: 'rev-1' }]);

      await expect(
        service.updateRevision(
          'sheet-1',
          'rev-1',
          { items: [subrecipeItem] },
          'rest-1',
        ),
      ).rejects.toThrow(new BadRequestException('Subreceita cria ciclo'));
    });

    it('lança BadRequestException quando a subreceita aponta para a própria revisão', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValueOnce(
        draftFixture,
      );

      await expect(
        service.updateRevision(
          'sheet-1',
          'rev-1',
          { items: [{ ...subrecipeItem, subrecipeRevisionId: 'rev-1' }] },
          'rest-1',
        ),
      ).rejects.toThrow(BadRequestException);

      expect(mockPrisma.technicalSheetRevision.findFirst).toHaveBeenCalledTimes(
        1,
      );
    });

    it('lança BadRequestException quando a quantidade não é positiva', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValueOnce(
        draftFixture,
      );

      await expect(
        service.updateRevision(
          'sheet-1',
          'rev-1',
          {
            items: [
              {
                kind: SheetItemKind.INGREDIENT,
                ingredientId: 'ing-1',
                base: MeasurementBase.PB,
                quantity: 0,
                unit: Unit.KG,
              },
            ],
          },
          'rest-1',
        ),
      ).rejects.toThrow(BadRequestException);

      expect(mockPrisma.ingredient.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('etapas e alergênicos', () => {
    it('substitui etapas e alergênicos no DRAFT em ordem', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(draftFixture)
        .mockResolvedValueOnce(draftFixture);

      await service.updateRevision(
        'sheet-1',
        'rev-1',
        {
          steps: [
            { procedure: 'Pesar ingredientes' },
            { procedure: 'Cozinhar', sortOrder: 5 },
          ],
          allergens: [
            { name: 'Lactose', crossContaminationRisk: true },
            { name: 'Glúten' },
          ],
        },
        'rest-1',
      );

      expect(mockPrisma.sheetStep.deleteMany).toHaveBeenCalledWith({
        where: { revisionId: 'rev-1' },
      });
      expect(mockPrisma.sheetStep.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            revisionId: 'rev-1',
            sortOrder: 0,
            procedure: 'Pesar ingredientes',
          }),
          expect.objectContaining({
            revisionId: 'rev-1',
            sortOrder: 5,
            procedure: 'Cozinhar',
          }),
        ],
      });
      expect(mockPrisma.sheetAllergen.deleteMany).toHaveBeenCalledWith({
        where: { revisionId: 'rev-1' },
      });
      expect(mockPrisma.sheetAllergen.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            revisionId: 'rev-1',
            name: 'Lactose',
            crossContaminationRisk: true,
          }),
          expect.objectContaining({
            revisionId: 'rev-1',
            name: 'Glúten',
            crossContaminationRisk: false,
          }),
        ],
      });
    });
  });

  describe('getRevision', () => {
    it('inclui itens ordenados com insumo, subreceita e ficha, etapas e alergênicos', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
        detailedRevision,
      );

      const result = await service.getRevision('sheet-1', 'rev-2', 'rest-1');

      expect(mockPrisma.technicalSheetRevision.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'rev-2',
          sheetId: 'sheet-1',
          sheet: { restaurantId: 'rest-1' },
        },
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
      });
      expect(result.items).toEqual([itemFixture]);
      expect(result.items[0].ingredientId).toBe('ing-1');
      expect(result.steps).toEqual([stepFixture]);
      expect(result.allergens).toEqual([allergenFixture]);
    });

    it('lança NotFoundException para revisão de outro restaurante', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(null);

      await expect(
        service.getRevision('sheet-1', 'rev-2', 'rest-2'),
      ).rejects.toThrow(NotFoundException);

      expect(mockPrisma.technicalSheetRevision.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'rev-2',
            sheetId: 'sheet-1',
            sheet: { restaurantId: 'rest-2' },
          },
        }),
      );
    });
  });
});
