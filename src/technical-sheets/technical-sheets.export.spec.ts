import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  LeftoverPolicy,
  MeasurementBase,
  RevisionStatus,
  SheetItemKind,
  Unit,
} from '@prisma/client';
import { TechnicalSheetsService } from './technical-sheets.service';
import { PrismaService } from '../common/prisma.service';

const chicken = {
  id: 'ing-1',
  restaurantId: 'rest-1',
  name: 'Peito de frango',
  unit: Unit.KG,
  costPrice: 20,
};

const rice = {
  id: 'ing-rice',
  restaurantId: 'rest-1',
  name: 'Arroz',
  unit: Unit.KG,
  costPrice: 10,
};

const itemFixture = {
  id: 'item-1',
  revisionId: 'rev-2',
  sortOrder: 0,
  kind: SheetItemKind.INGREDIENT,
  ingredientId: 'ing-1',
  subrecipeRevisionId: null,
  base: MeasurementBase.PC,
  quantity: 3.6,
  unit: Unit.KG,
  fc: 1.1,
  fco: 0.72,
  notes: null,
  ingredient: chicken,
  subrecipeRevision: null,
};

const stepFixture = {
  id: 'step-1',
  revisionId: 'rev-2',
  sortOrder: 0,
  procedure: 'Cozinhar em água fervente',
  parameter: '100',
  controlPoint: 'C',
  criterion: '10 min',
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

const subRevisionFixture = {
  id: 'rev-sub',
  sheetId: 'sheet-sub',
  revisionNumber: 1,
  status: RevisionStatus.APPROVED,
  yieldWeight: 4,
  yieldUnit: Unit.KG,
  standardPortion: null,
  portionUnit: Unit.G,
  plannedPortions: null,
  leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
  packagingCost: null,
  otherCosts: null,
  approvedAt: new Date('2026-01-02'),
  createdAt: new Date('2026-01-01'),
  items: [
    {
      ...itemFixture,
      id: 'item-sub',
      revisionId: 'rev-sub',
      ingredientId: 'ing-rice',
      base: MeasurementBase.PB,
      quantity: 4,
      fc: null,
      fco: null,
      ingredient: rice,
    },
  ],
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
  approvedAt: new Date('2026-01-02'),
  createdAt: new Date('2026-01-01'),
  items: [itemFixture],
  steps: [stepFixture],
  allergens: [allergenFixture],
  sheet: { code: 'PROT-001', name: 'Peito de frango desfiado' },
};

const mockPrisma = {
  technicalSheetRevision: { findFirst: jest.fn() },
  ingredient: { findFirst: jest.fn() },
};

describe('TechnicalSheetsService — prévia e exportação', () => {
  let service: TechnicalSheetsService;

  beforeEach(async () => {
    jest.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TechnicalSheetsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<TechnicalSheetsService>(TechnicalSheetsService);
  });

  describe('calculate', () => {
    it('calcula os totais de uma revisão carregada com escopo de restaurante', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
        revisionFixture,
      );

      const totals = await service.calculate({ revisionId: 'rev-2' }, 'rest-1');

      expect(mockPrisma.technicalSheetRevision.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'rev-2', sheet: { restaurantId: 'rest-1' } },
        }),
      );
      expect(totals.targetUseful).toBeCloseTo(3.6);
      expect(totals.scale).toBeCloseTo(1);
      expect(totals.costTotal).toBeCloseTo(110);
      expect(totals.costPerPortion).toBeCloseTo(110 / 24);
      expect(totals.costComplete).toBe(true);
      expect(totals.purchaseNeeds).toHaveLength(1);
      expect(totals.purchaseNeeds[0].quantity).toBeCloseTo(5.5);
    });

    it('devolve 404 para revisão de outro restaurante', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(null);

      await expect(
        service.calculate({ revisionId: 'rev-2' }, 'rest-2'),
      ).rejects.toThrow(NotFoundException);
    });

    it('calcula um payload sem gravar resolvendo o insumo com escopo', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(chicken);

      const totals = await service.calculate(
        {
          revision: {
            yieldWeight: 3.6,
            yieldUnit: Unit.KG,
            standardPortion: 150,
            portionUnit: Unit.G,
            plannedPortions: 24,
            items: [
              {
                kind: SheetItemKind.INGREDIENT,
                ingredientId: 'ing-1',
                base: MeasurementBase.PC,
                quantity: 3.6,
                unit: Unit.KG,
                fc: 1.1,
                fco: 0.72,
              },
            ],
          },
        },
        'rest-1',
      );

      expect(mockPrisma.ingredient.findFirst).toHaveBeenCalledWith({
        where: { id: 'ing-1', restaurantId: 'rest-1' },
        include: { supplier: { select: { name: true } } },
      });
      expect(totals.costTotal).toBeCloseTo(110);
      expect(totals.costPerPortion).toBeCloseTo(110 / 24);
      expect(totals.purchaseNeeds[0].quantity).toBeCloseTo(5.5);
    });

    it('respeita packagingCost/otherCosts nulos como zero no payload', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(chicken);

      const totals = await service.calculate(
        {
          revision: {
            yieldWeight: 3.6,
            standardPortion: 150,
            plannedPortions: 24,
            packagingCost: undefined,
            otherCosts: undefined,
            items: [
              {
                kind: SheetItemKind.INGREDIENT,
                ingredientId: 'ing-1',
                base: MeasurementBase.PB,
                quantity: 3.6,
                unit: Unit.KG,
              },
            ],
          },
        },
        'rest-1',
      );

      expect(totals.costTotal).toBeCloseTo(72);
    });

    it('resolve subreceitas do payload no banco e rola o custo', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
        subRevisionFixture,
      );

      const totals = await service.calculate(
        {
          revision: {
            yieldWeight: 4,
            yieldUnit: Unit.KG,
            standardPortion: 200,
            portionUnit: Unit.G,
            plannedPortions: 20,
            items: [
              {
                kind: SheetItemKind.SUBRECIPE,
                subrecipeRevisionId: 'rev-sub',
                base: MeasurementBase.PB,
                quantity: 1,
                unit: Unit.KG,
              },
            ],
          },
        },
        'rest-1',
      );

      expect(mockPrisma.technicalSheetRevision.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'rev-sub', sheet: { restaurantId: 'rest-1' } },
        }),
      );
      expect(totals.costTotal).toBeCloseTo(10);
      expect(totals.purchaseNeeds).toEqual([
        {
          ingredientId: 'ing-rice',
          ingredientName: 'Arroz',
          quantity: 1,
          unit: Unit.KG,
        },
      ]);
    });

    it('rejeita quando revisionId e revision vêm juntos ou nenhum vem', async () => {
      await expect(service.calculate({}, 'rest-1')).rejects.toThrow(
        BadRequestException,
      );
      await expect(
        service.calculate(
          {
            revisionId: 'rev-2',
            revision: {
              items: [],
            },
          },
          'rest-1',
        ),
      ).rejects.toThrow(BadRequestException);

      expect(
        mockPrisma.technicalSheetRevision.findFirst,
      ).not.toHaveBeenCalled();
    });

    it('traduz erro de dimensão em 400', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
        ...revisionFixture,
        items: [
          {
            ...itemFixture,
            unit: Unit.KG,
            ingredient: { ...chicken, unit: Unit.L },
          },
        ],
      });

      await expect(
        service.calculate({ revisionId: 'rev-2' }, 'rest-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('devolve 404 quando o insumo do payload não existe no restaurante', async () => {
      mockPrisma.ingredient.findFirst.mockResolvedValue(null);

      await expect(
        service.calculate(
          {
            revision: {
              yieldWeight: 1,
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
          },
          'rest-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('exportCsv', () => {
    it('exporta a revisão com cabeçalho Ficha, número, custo e uma linha por seção', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
        revisionFixture,
      );

      const csv = await service.exportCsv('sheet-1', 'rev-2', 'rest-1');
      const lines = csv.split('\n');

      expect(mockPrisma.technicalSheetRevision.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'rev-2',
            sheetId: 'sheet-1',
            sheet: { restaurantId: 'rest-1' },
          },
        }),
      );
      expect(csv.startsWith('Ficha;PROT-001;Peito de frango desfiado')).toBe(
        true,
      );
      expect(csv).toContain('Revisao;2;APPROVED');
      expect(csv).toContain('Custo total;110,00');
      expect(csv).toContain('Custo por kg util;30,56');
      expect(csv).toContain('Custo por porcao;4,58');
      expect(lines).toContain(
        'Item;0;INGREDIENT;Peito de frango;CONTRIBUTING;PC;3,6;KG;KG;1,1;0,72;5,5;5;3,6;20,00;;110,00',
      );
      expect(lines).toContain('Passo;0;Cozinhar em água fervente;100;C;10 min');
      expect(lines).toContain('Alergenico;Glúten;false');
      expect(lines.filter((line) => line.startsWith('Item;'))).toHaveLength(1);
      expect(lines.filter((line) => line.startsWith('Passo;'))).toHaveLength(1);
      expect(
        lines.filter((line) => line.startsWith('Alergenico;')),
      ).toHaveLength(1);
    });

    it('devolve 404 para revisão de outro restaurante', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(null);

      await expect(
        service.exportCsv('sheet-1', 'rev-2', 'rest-2'),
      ).rejects.toThrow(NotFoundException);
    });

    it('traduz erro de cálculo em 400', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
        ...revisionFixture,
        items: [
          {
            ...itemFixture,
            unit: Unit.KG,
            ingredient: { ...chicken, unit: Unit.L },
          },
        ],
      });

      await expect(
        service.exportCsv('sheet-1', 'rev-2', 'rest-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
