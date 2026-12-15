import {
  LeftoverPolicy,
  MeasurementBase,
  RevisionStatus,
  SheetItemKind,
  Unit,
} from '@prisma/client';
import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CalculationError, UnitConversionError } from './calculation/units';
import { TechnicalSheetsService } from './technical-sheets.service';
import { PrismaService } from '../common/prisma.service';
import { computeTotals } from './technical-sheets.totals';
import {
  TotalsIngredient,
  TotalsItem,
  TotalsRevision,
} from './technical-sheets.types';

function ingredient(
  id: string,
  name: string,
  unit: Unit,
  costPrice: number | null,
): TotalsIngredient {
  return { id, name, unit, costPrice };
}

function ingredientItem(
  overrides: Partial<TotalsItem> & { ingredient: TotalsIngredient },
): TotalsItem {
  return {
    kind: SheetItemKind.INGREDIENT,
    base: MeasurementBase.PB,
    quantity: 1,
    unit: overrides.ingredient.unit,
    fc: null,
    fco: null,
    ...overrides,
  };
}

function baseRevision(overrides: Partial<TotalsRevision>): TotalsRevision {
  return {
    yieldWeight: null,
    yieldUnit: Unit.KG,
    standardPortion: null,
    portionUnit: Unit.G,
    plannedPortions: null,
    leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
    packagingCost: 0,
    otherCosts: 0,
    items: [],
    ...overrides,
  };
}

const chicken = ingredient('ing-chicken', 'Peito de frango', Unit.KG, 20);

describe('computeTotals', () => {
  describe('ficha de um componente', () => {
    const revision = baseRevision({
      yieldWeight: 3.6,
      standardPortion: 150,
      plannedPortions: 24,
      items: [
        ingredientItem({
          base: MeasurementBase.PC,
          quantity: 3.6,
          unit: Unit.KG,
          fc: 1.1,
          fco: 0.72,
          ingredient: chicken,
        }),
      ],
    });

    it('resolve alvo, escala, custo e custo por porção', () => {
      const totals = computeTotals(revision);

      expect(totals.targetUseful).toBeCloseTo(3.6);
      expect(totals.scale).toBeCloseTo(1);
      expect(totals.costTotal).toBeCloseTo(72);
      expect(totals.costPerPortion).toBeCloseTo(3);
      expect(totals.costComplete).toBe(true);
      // 3.6 KG - 24 × 0.15 KG deixa resíduo de ponto flutuante; a prévia expõe 0.
      expect(totals.leftover).toBe(0);
      expect(totals.missingPrices).toEqual([]);
    });

    it('calcula a necessidade de compra PC: 3.6 / 0.72 * 1.1 = 5.5 KG', () => {
      const totals = computeTotals(revision);

      expect(totals.purchaseNeeds).toHaveLength(1);
      expect(totals.purchaseNeeds[0]).toEqual({
        ingredientId: 'ing-chicken',
        ingredientName: 'Peito de frango',
        quantity: expect.any(Number),
        unit: Unit.KG,
      });
      expect(totals.purchaseNeeds[0].quantity).toBeCloseTo(5.5, 10);
    });
  });

  describe('escala e compra PC', () => {
    const revision = baseRevision({
      yieldWeight: 3.6,
      standardPortion: 150,
      plannedPortions: 25,
      items: [
        ingredientItem({
          base: MeasurementBase.PC,
          quantity: 3.6,
          unit: Unit.KG,
          fc: 1.1,
          fco: 0.72,
          ingredient: chicken,
        }),
      ],
    });

    it('escala a ficha para 25 porções', () => {
      const totals = computeTotals(revision);

      expect(totals.targetUseful).toBeCloseTo(3.75);
      expect(totals.scale).toBeCloseTo(1.041666, 5);
      expect(totals.costTotal).toBeCloseTo(75);
      expect(totals.costPerPortion).toBeCloseTo(3);
      expect(totals.purchaseNeeds[0].quantity).toBeCloseTo(5.729167, 5);
    });
  });

  describe('ficha multi-item', () => {
    const revision = baseRevision({
      yieldWeight: 10,
      standardPortion: 200,
      plannedPortions: 50,
      items: [
        ingredientItem({
          base: MeasurementBase.PL,
          quantity: 5,
          unit: Unit.KG,
          fc: 1.25,
          ingredient: ingredient('ing-a', 'Insumo A', Unit.KG, 10),
        }),
        ingredientItem({
          base: MeasurementBase.PL,
          quantity: 5,
          unit: Unit.KG,
          fc: 1.25,
          ingredient: ingredient('ing-b', 'Insumo B', Unit.KG, 10),
        }),
        ingredientItem({
          base: MeasurementBase.PC,
          quantity: 2,
          unit: Unit.KG,
          fc: 1.1,
          fco: 0.72,
          ingredient: ingredient('ing-c', 'Insumo C', Unit.KG, 5),
        }),
      ],
    });

    it('mantém a escala 1 e calcula a compra por linha', () => {
      const totals = computeTotals(revision);

      expect(totals.targetUseful).toBeCloseTo(10);
      expect(totals.scale).toBeCloseTo(1);
      expect(totals.purchaseNeeds.map((need) => need.ingredientId)).toEqual([
        'ing-a',
        'ing-b',
        'ing-c',
      ]);
      expect(totals.purchaseNeeds[0].quantity).toBeCloseTo(6.25);
      expect(totals.purchaseNeeds[1].quantity).toBeCloseTo(6.25);
      expect(totals.purchaseNeeds[2].quantity).toBeCloseTo(3.0555556, 6);
    });

    it('agrega a necessidade de compra por insumo quando ele repete', () => {
      const repeated = baseRevision({
        yieldWeight: 10,
        standardPortion: 200,
        plannedPortions: 50,
        items: [
          ingredientItem({
            base: MeasurementBase.PL,
            quantity: 5,
            unit: Unit.KG,
            fc: 1.25,
            ingredient: ingredient('ing-a', 'Insumo A', Unit.KG, 10),
          }),
          ingredientItem({
            base: MeasurementBase.PB,
            quantity: 1,
            unit: Unit.KG,
            ingredient: ingredient('ing-a', 'Insumo A', Unit.KG, 10),
          }),
        ],
      });

      const totals = computeTotals(repeated);

      expect(totals.purchaseNeeds).toEqual([
        {
          ingredientId: 'ing-a',
          ingredientName: 'Insumo A',
          quantity: 7.25,
          unit: Unit.KG,
        },
      ]);
    });
  });

  describe('subreceita', () => {
    const subRevision = baseRevision({
      yieldWeight: 4,
      yieldUnit: Unit.KG,
      items: [
        ingredientItem({
          quantity: 4,
          unit: Unit.KG,
          ingredient: ingredient('ing-rice', 'Arroz', Unit.KG, 10),
        }),
      ],
    });

    const revision = baseRevision({
      yieldWeight: 4,
      standardPortion: 200,
      plannedPortions: 20,
      items: [
        {
          kind: SheetItemKind.SUBRECIPE,
          base: MeasurementBase.PB,
          quantity: 1,
          unit: Unit.KG,
          fc: null,
          fco: null,
          subrecipe: subRevision,
        },
      ],
    });

    it('aplica o fator da subreceita e rola o custo dos insumos', () => {
      const totals = computeTotals(revision);

      expect(totals.scale).toBeCloseTo(1);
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
  });

  describe('preço ausente', () => {
    const revision = baseRevision({
      yieldWeight: 2,
      standardPortion: 100,
      plannedPortions: 20,
      packagingCost: 2,
      otherCosts: 3,
      items: [
        ingredientItem({
          quantity: 1,
          unit: Unit.KG,
          ingredient: ingredient('ing-priced', 'Com preço', Unit.KG, 10),
        }),
        ingredientItem({
          quantity: 1,
          unit: Unit.KG,
          ingredient: ingredient('ing-missing', 'Sem preço', Unit.KG, null),
        }),
      ],
    });

    it('marca o custo como incompleto, lista o insumo e soma o restante', () => {
      const totals = computeTotals(revision);

      expect(totals.costComplete).toBe(false);
      expect(totals.missingPrices).toEqual(['ing-missing']);
      expect(totals.costTotal).toBeCloseTo(15);
      expect(totals.costPerPortion).toBeCloseTo(0.75);
    });
  });

  describe('sobra', () => {
    const revision = baseRevision({
      yieldWeight: 3.5,
      standardPortion: 150,
      plannedPortions: 23,
      items: [
        ingredientItem({
          quantity: 3.5,
          unit: Unit.KG,
          ingredient: ingredient('ing-priced', 'Com preço', Unit.KG, 10),
        }),
      ],
    });

    it('calcula 0.05 KG de sobra e desconta do custo só em DISCOUNT_FROM_COST', () => {
      const allToPortions = computeTotals(revision);
      const discount = computeTotals({
        ...revision,
        leftoverPolicy: LeftoverPolicy.DISCOUNT_FROM_COST,
      });

      expect(allToPortions.leftover).toBeCloseTo(0.05);
      // Sobra real não é afetada pelo snap de resíduo (~1e-16).
      expect(allToPortions.leftover).not.toBe(0);
      // custo do item = 3.5 KG * (3.45 / 3.5) * 10 = 34.5
      expect(allToPortions.costPerPortion).toBeCloseTo(34.5 / 23);
      // leftoverValue = 0.05 * (34.5 / 3.5) = ~0.492857
      expect(discount.costPerPortion).toBeCloseTo(
        (34.5 - 0.05 * (34.5 / 3.5)) / 23,
      );
    });
  });

  describe('erros', () => {
    it('lança UnitConversionError/CalculationError para dimensões incompatíveis', () => {
      const revision = baseRevision({
        yieldWeight: 1,
        standardPortion: 100,
        plannedPortions: 10,
        items: [
          ingredientItem({
            quantity: 1,
            unit: Unit.KG,
            ingredient: ingredient('ing-liquid', 'Líquido', Unit.L, 10),
          }),
        ],
      });

      expect(() => computeTotals(revision)).toThrow(UnitConversionError);
      expect(() => computeTotals(revision)).toThrow(CalculationError);
    });

    it('lança CalculationError quando não há alvo nem rendimento', () => {
      expect(() => computeTotals(baseRevision({}))).toThrow(CalculationError);
    });

    it('lança CalculationError quando há alvo mas o rendimento é nulo', () => {
      const revision = baseRevision({
        standardPortion: 100,
        plannedPortions: 10,
        items: [
          ingredientItem({
            quantity: 1,
            ingredient: ingredient('ing-1', 'Insumo', Unit.KG, 10),
          }),
        ],
      });

      expect(() => computeTotals(revision)).toThrow(CalculationError);
    });
  });

  describe('sem porções planejadas', () => {
    it('usa o rendimento como alvo e deixa sobra/custo por porção nulos', () => {
      const totals = computeTotals(
        baseRevision({
          yieldWeight: 3.6,
          items: [
            ingredientItem({
              quantity: 3.6,
              unit: Unit.KG,
              ingredient: chicken,
            }),
          ],
        }),
      );

      expect(totals.targetUseful).toBeCloseTo(3.6);
      expect(totals.scale).toBeCloseTo(1);
      expect(totals.leftover).toBeNull();
      expect(totals.costPerPortion).toBeNull();
      expect(totals.costTotal).toBeCloseTo(72);
    });
  });

  describe('meta de cálculo', () => {
    const revision = baseRevision({
      yieldWeight: 3.6,
      yieldUnit: Unit.KG,
      standardPortion: 150,
      portionUnit: Unit.G,
      plannedPortions: 24,
      leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
      items: [
        ingredientItem({
          base: MeasurementBase.PB,
          quantity: 3.6,
          unit: Unit.KG,
          ingredient: chicken,
        }),
      ],
    });

    it('usa a meta em porções no lugar do planejado da revisão', () => {
      const totals = computeTotals(revision, { plannedPortions: 12 });

      expect(totals.targetUseful).toBeCloseTo(1.8, 10);
      expect(totals.scale).toBeCloseTo(0.5, 10);
      expect(totals.plannedPortions).toBe(12);
      expect(totals.costTotal).toBeCloseTo(36, 10);
      expect(totals.costPerPortion).toBeCloseTo(3, 10);
      expect(totals.purchaseNeeds[0].quantity).toBeCloseTo(1.8, 10);
    });

    it('usa a meta em peso mesmo quando a revisão tem porções planejadas', () => {
      const totals = computeTotals(revision, { plannedWeight: 1.8 });

      expect(totals.targetUseful).toBeCloseTo(1.8, 10);
      expect(totals.scale).toBeCloseTo(0.5, 10);
      expect(totals.yieldWeight).toBe(3.6);
      expect(totals.costTotal).toBeCloseTo(36, 10);
      expect(totals.costPerPortion).toBeNull();
      expect(totals.purchaseNeeds[0].quantity).toBeCloseTo(1.8, 10);
    });

    it('recusa meta em porções quando a revisão não tem porção padrão', () => {
      const semPorcao = baseRevision({
        yieldWeight: 3.6,
        standardPortion: null,
        plannedPortions: 24,
        items: [
          ingredientItem({
            base: MeasurementBase.PB,
            quantity: 3.6,
            unit: Unit.KG,
            ingredient: chicken,
          }),
        ],
      });

      expect(() => computeTotals(semPorcao, { plannedPortions: 12 })).toThrow(
        new CalculationError('Porção padrão é obrigatória para meta em porções'),
      );
    });
  });
});

describe('TechnicalSheetsService — prévia de cálculo', () => {
  const mockPrisma = {
    ingredient: { findFirst: jest.fn() },
    yieldCatalogFactor: { findUnique: jest.fn() },
    technicalSheetRevision: { findFirst: jest.fn() },
  };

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

  it('resolve fatores explícitos do catálogo na prévia de conteúdo sem FC/FCo', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue({
      id: 'ing-1',
      restaurantId: 'rest-1',
      name: 'Frango',
      unit: Unit.KG,
      costPrice: 5.5,
    });
    mockPrisma.yieldCatalogFactor.findUnique
      .mockResolvedValueOnce({ id: 'f-fc', fator: 1.1 })
      .mockResolvedValueOnce({ id: 'f-fco', fator: 0.72 });

    const result = await service.calculate(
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
              factorId: 'f-fc',
              fcoFactorId: 'f-fco',
            },
          ],
        },
      },
      'rest-1',
    );

    expect(mockPrisma.yieldCatalogFactor.findUnique).toHaveBeenNthCalledWith(1, {
      where: { id: 'f-fc' },
      select: { id: true, fator: true },
    });
    expect(mockPrisma.yieldCatalogFactor.findUnique).toHaveBeenNthCalledWith(2, {
      where: { id: 'f-fco' },
      select: { id: true, fator: true },
    });

    expect(result.costTotal).toBeCloseTo(19.8, 6);
    expect(result.purchaseNeeds[0].quantity).toBeCloseTo(5.5, 6);
  });

  it('rejeita fator explícito em item de subreceita na prévia', async () => {
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
      id: 'rev-sub',
      status: RevisionStatus.APPROVED,
      yieldWeight: 4,
      yieldUnit: Unit.KG,
      standardPortion: null,
      portionUnit: Unit.G,
      plannedPortions: null,
      leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
      packagingCost: null,
      otherCosts: null,
      items: [
        {
          kind: SheetItemKind.INGREDIENT,
          ingredientId: 'ing-rice',
          subrecipeRevisionId: null,
          base: MeasurementBase.PB,
          quantity: 4,
          unit: Unit.KG,
          fc: null,
          fco: null,
          ingredient: {
            id: 'ing-rice',
            name: 'Arroz',
            unit: Unit.KG,
            costPrice: 10,
          },
        },
      ],
    });

    await expect(
      service.calculate(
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
                factorId: 'factor-fc',
              },
            ],
          },
        },
        'rest-1',
      ),
    ).rejects.toThrow(
      new BadRequestException('Item de subreceita não aceita fator'),
    );
  });

  it('recusa porções e peso juntos na prévia do serviço', async () => {
    await expect(
      service.calculate(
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
                base: MeasurementBase.PB,
                quantity: 3.6,
                unit: Unit.KG,
              },
            ],
          },
          plannedPortions: 12,
          plannedWeight: 1.8,
        },
        'rest-1',
      ),
    ).rejects.toThrow(
      new BadRequestException('Informe porções ou peso, mas não ambos'),
    );
  });
});
