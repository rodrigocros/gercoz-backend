import {
  LeftoverPolicy,
  MeasurementBase,
  RevisionStatus,
  SheetItemKind,
  Unit,
  YieldMode,
  YieldRole,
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
  priceOrigin: string | null = null,
): TotalsIngredient {
  return { id, name, unit, costPrice, priceOrigin };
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
    yieldMode: YieldMode.FORMULATION,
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

const chicken = ingredient(
  'ing-chicken',
  'Peito de frango',
  Unit.KG,
  20,
  'Fornecedor Frango',
);
const rice = ingredient('ing-rice', 'Arroz', Unit.KG, 6);
const water = ingredient('ing-water', 'Água', Unit.L, 0);
const oil = ingredient('ing-oil', 'Óleo', Unit.L, 8);
const salt = ingredient('ing-salt', 'Sal', Unit.KG, 2);

describe('computeTotals', () => {
  describe('ficha de um componente (frango)', () => {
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

    it('custa pelo PB (5,5 kg × R$ 20 = R$ 110,00) e não pelo PC', () => {
      const totals = computeTotals(revision);

      expect(totals.targetUseful).toBeCloseTo(3.6);
      expect(totals.usefulWeight).toBeCloseTo(3.6);
      expect(totals.scale).toBeCloseTo(1);
      expect(totals.costTotal).toBeCloseTo(110, 10);
      expect(totals.costPerKgUseful).toBeCloseTo(110 / 3.6, 10);
      expect(totals.costAssignedToPortions).toBeCloseTo(110, 10);
      expect(totals.costPerPortion).toBeCloseTo(110 / 24, 10);
      expect(totals.costComplete).toBe(true);
      // 3.6 KG - 24 × 0.15 KG deixa resíduo de ponto flutuante; a prévia expõe 0.
      expect(totals.leftover).toBe(0);
      expect(totals.leftoverValue).toBe(0);
      expect(totals.missingPrices).toEqual([]);
    });

    it('calcula a necessidade de compra PC: 3.6 / 0.72 * 1.1 = 5.5 KG', () => {
      const totals = computeTotals(revision);

      expect(totals.purchaseNeeds).toEqual([
        {
          ingredientId: 'ing-chicken',
          ingredientName: 'Peito de frango',
          quantity: expect.any(Number),
          unit: Unit.KG,
        },
      ]);
      expect(totals.purchaseNeeds[0].quantity).toBeCloseTo(5.5, 10);
    });

    it('expõe a memória do item na unidade do insumo', () => {
      const totals = computeTotals(revision);

      expect(totals.items).toHaveLength(1);
      expect(totals.items[0]).toMatchObject({
        kind: SheetItemKind.INGREDIENT,
        name: 'Peito de frango',
        yieldRole: YieldRole.CONTRIBUTING,
        base: MeasurementBase.PC,
        inputQuantity: 3.6,
        inputUnit: Unit.KG,
        unit: Unit.KG,
        pb: 5.5,
        pl: 5,
        pc: 3.6,
        fc: 1.1,
        fco: 0.72,
        price: 20,
        priceOrigin: 'Fornecedor Frango',
        lineCost: 110,
      });
    });

    it('converte quantidade digitada em G para a unidade KG do insumo', () => {
      const totals = computeTotals(
        baseRevision({
          yieldWeight: 1,
          items: [
            ingredientItem({
              base: MeasurementBase.PB,
              quantity: 500,
              unit: Unit.G,
              ingredient: chicken,
            }),
          ],
        }),
      );

      expect(totals.items[0]).toMatchObject({
        inputQuantity: 500,
        inputUnit: Unit.G,
        unit: Unit.KG,
        pb: 0.5,
        price: 20,
        lineCost: 10,
      });
      expect(totals.costTotal).toBeCloseTo(10, 10);
      expect(totals.purchaseNeeds[0].quantity).toBeCloseTo(0.5, 10);
    });
  });

  describe('arroz e auxiliares DIRECT (seção 10)', () => {
    function riceRevision(
      fco: number,
      options: Partial<TotalsRevision> = {},
    ): TotalsRevision {
      return baseRevision({
        yieldWeight: 2.8,
        standardPortion: 100,
        plannedPortions: 28,
        items: [
          ingredientItem({
            base: MeasurementBase.PL,
            quantity: 1,
            unit: Unit.KG,
            fc: 1,
            fco,
            ingredient: rice,
          }),
          ingredientItem({
            base: MeasurementBase.DIRECT,
            quantity: 2,
            unit: Unit.L,
            ingredient: water,
          }),
          ingredientItem({
            base: MeasurementBase.DIRECT,
            quantity: 0.03,
            unit: Unit.L,
            ingredient: oil,
          }),
          ingredientItem({
            base: MeasurementBase.DIRECT,
            quantity: 0.01,
            unit: Unit.KG,
            ingredient: salt,
          }),
        ],
        ...options,
      });
    }

    it('FCo 2,80: R$ 6,26 no total, 28 porções, R$ 2,24/kg e R$ 0,22/porção', () => {
      const totals = computeTotals(riceRevision(2.8));

      expect(totals.costTotal).toBeCloseTo(6.26, 10);
      expect(totals.plannedPortions).toBe(28);
      expect(totals.leftover).toBe(0);
      expect(totals.leftoverValue).toBe(0);
      expect(Number(totals.costPerKgUseful.toFixed(2))).toBe(2.24);
      expect(Number(totals.costPerPortion.toFixed(2))).toBe(0.22);
      expect(totals.missingPrices).toEqual([]);
      expect(totals.costComplete).toBe(true);
      // Preço zero é preço válido: a água entra com custo 0.
      expect(totals.items[1]).toMatchObject({
        name: 'Água',
        yieldRole: YieldRole.AUXILIARY,
        base: MeasurementBase.DIRECT,
        pb: null,
        pl: null,
        pc: null,
        price: 0,
        lineCost: 0,
      });
      expect(totals.items[0]).toMatchObject({
        pb: 1,
        pl: 1,
        pc: 2.8,
        price: 6,
        lineCost: 6,
      });
      expect(totals.purchaseNeeds).toEqual([
        {
          ingredientId: 'ing-rice',
          ingredientName: 'Arroz',
          quantity: 1,
          unit: Unit.KG,
        },
        {
          ingredientId: 'ing-water',
          ingredientName: 'Água',
          quantity: 2,
          unit: Unit.L,
        },
        {
          ingredientId: 'ing-oil',
          ingredientName: 'Óleo',
          quantity: 0.03,
          unit: Unit.L,
        },
        {
          ingredientId: 'ing-salt',
          ingredientName: 'Sal',
          quantity: 0.01,
          unit: Unit.KG,
        },
      ]);
    });

    it('FCo 2,60 em modo componente: rendimento 2,6 kg, 26 porções e R$ 0,24/porção', () => {
      const totals = computeTotals(
        riceRevision(2.6, {
          yieldMode: YieldMode.COMPONENT,
          yieldWeight: 99,
          plannedPortions: 28,
        }),
      );

      expect(totals.yieldMode).toBe(YieldMode.COMPONENT);
      expect(totals.yieldWeight).toBeCloseTo(2.6, 10);
      expect(totals.targetUseful).toBeCloseTo(2.6, 10);
      expect(totals.scale).toBeCloseTo(1, 10);
      expect(totals.plannedPortions).toBe(26);
      expect(totals.leftover).toBe(0);
      expect(totals.costTotal).toBeCloseTo(6.26, 10);
      expect(Number(totals.costPerPortion.toFixed(2))).toBe(0.24);
    });
  });

  describe('políticas de sobra e valor da sobra', () => {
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

    it('calcula a sobra de 0,05 kg e seu valor pelo custo/kg', () => {
      const totals = computeTotals(revision);

      expect(totals.leftover).toBeCloseTo(0.05, 10);
      expect(totals.costTotal).toBeCloseTo(35, 10);
      expect(totals.costPerKgUseful).toBeCloseTo(10, 10);
      expect(totals.leftoverValue).toBeCloseTo(0.5, 10);
    });

    it('ALL_TO_PORTIONS imputa todo o custo às porções', () => {
      const totals = computeTotals(revision);

      expect(totals.costAssignedToPortions).toBeCloseTo(35, 10);
      expect(totals.costPerPortion).toBeCloseTo(35 / 23, 10);
    });

    it('LEFTOVER_SEPARATE e DISCOUNT_FROM_COST abatem o valor da sobra', () => {
      const separated = computeTotals({
        ...revision,
        leftoverPolicy: LeftoverPolicy.LEFTOVER_SEPARATE,
      });
      const discount = computeTotals({
        ...revision,
        leftoverPolicy: LeftoverPolicy.DISCOUNT_FROM_COST,
      });

      expect(separated.costAssignedToPortions).toBeCloseTo(34.5, 10);
      expect(separated.costPerPortion).toBeCloseTo(34.5 / 23, 10);
      expect(discount.costAssignedToPortions).toBeCloseTo(34.5, 10);
      expect(discount.costPerPortion).toBeCloseTo(34.5 / 23, 10);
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

    it('marca custo incompleto, lista o insumo e soma o restante', () => {
      const totals = computeTotals(revision);

      expect(totals.costComplete).toBe(false);
      expect(totals.missingPrices).toEqual(['ing-missing']);
      expect(totals.costTotal).toBeCloseTo(15, 10);
      expect(totals.costPerPortion).toBeCloseTo(0.75, 10);
      expect(totals.items[1].lineCost).toBeNull();
    });
  });

  describe('embalagem e outros custos escalam com a meta', () => {
    const revision = baseRevision({
      yieldWeight: 10,
      standardPortion: 200,
      plannedPortions: 50,
      packagingCost: 2,
      otherCosts: 3,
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

    it('mantém escala 1 na prévia base e soma embalagem/outros', () => {
      const totals = computeTotals(revision);

      expect(totals.targetUseful).toBeCloseTo(10);
      expect(totals.scale).toBeCloseTo(1);
      expect(totals.packagingCost).toBeCloseTo(2);
      expect(totals.otherCosts).toBeCloseTo(3);
      // PB insumo A: 5 × 1,25 = 6,25 + 1 = 7,25 kg × R$ 10 = R$ 72,50.
      expect(totals.costTotal).toBeCloseTo(77.5, 10);
      expect(totals.purchaseNeeds).toEqual([
        {
          ingredientId: 'ing-a',
          ingredientName: 'Insumo A',
          quantity: 7.25,
          unit: Unit.KG,
        },
      ]);
    });

    it('escala embalagem/outros e insumos por plannedPortions na meta em porções', () => {
      const totals = computeTotals(revision, { plannedPortions: 25 });

      expect(totals.targetUseful).toBeCloseTo(5, 10);
      expect(totals.scale).toBeCloseTo(0.5, 10);
      expect(totals.packagingCost).toBeCloseTo(1, 10);
      expect(totals.otherCosts).toBeCloseTo(1.5, 10);
      expect(totals.costTotal).toBeCloseTo(72.5 * 0.5 + 2.5, 10);
      expect(totals.costPerPortion).toBeCloseTo((72.5 * 0.5 + 2.5) / 25, 10);
      expect(totals.purchaseNeeds[0].quantity).toBeCloseTo(3.625, 10);
    });

    it('recusa porções planejadas que excedem o rendimento', () => {
      expect(() => computeTotals({ ...revision, plannedPortions: 51 })).toThrow(
        CalculationError,
      );
    });
  });

  describe('subreceita', () => {
    const subRevision = baseRevision({
      yieldWeight: 4,
      yieldUnit: Unit.KG,
      packagingCost: 1,
      otherCosts: 0.5,
      items: [
        ingredientItem({
          quantity: 4,
          unit: Unit.KG,
          ingredient: ingredient('ing-rice-sub', 'Arroz', Unit.KG, 10),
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

    it('aplica fator, soma embalagem/outros da subreceita e expande filhos', () => {
      const totals = computeTotals(revision);

      expect(totals.scale).toBeCloseTo(1);
      // 4 kg arroz × R$ 10 = R$ 40; fator 1/4 → R$ 10; extras (1+0,5)/4 = 0,375.
      expect(totals.costTotal).toBeCloseTo(10.375, 10);
      expect(totals.purchaseNeeds).toEqual([
        {
          ingredientId: 'ing-rice-sub',
          ingredientName: 'Arroz',
          quantity: 1,
          unit: Unit.KG,
        },
      ]);
      expect(totals.items[0].lineCost).toBeCloseTo(10.375, 10);
      expect(totals.items[0].children).toHaveLength(1);
      expect(totals.items[0].children[0]).toMatchObject({
        name: 'Arroz',
        inputQuantity: 4,
        unit: Unit.KG,
        pb: 1,
        price: 10,
        lineCost: 10,
      });
    });

    it('escala filhos e embalagem da subreceita na meta', () => {
      const totals = computeTotals(revision, { plannedPortions: 10 });

      expect(totals.scale).toBeCloseTo(0.5, 10);
      expect(totals.costTotal).toBeCloseTo(10.375 * 0.5, 10);
      expect(totals.items[0].children[0].lineCost).toBeCloseTo(5, 10);
    });
  });

  describe('modo componente', () => {
    it('soma apenas PCs Contribuintes e ignora Auxiliares e Incorporados', () => {
      const totals = computeTotals(
        baseRevision({
          yieldMode: YieldMode.COMPONENT,
          yieldWeight: null,
          standardPortion: 100,
          items: [
            ingredientItem({
              base: MeasurementBase.PL,
              quantity: 1,
              unit: Unit.KG,
              fc: 1,
              fco: 2.8,
              ingredient: rice,
            }),
            ingredientItem({
              base: MeasurementBase.DIRECT,
              quantity: 0.01,
              unit: Unit.KG,
              yieldRole: YieldRole.INCORPORATED,
              ingredient: salt,
            }),
            ingredientItem({
              base: MeasurementBase.DIRECT,
              quantity: 2,
              unit: Unit.L,
              yieldRole: YieldRole.AUXILIARY,
              ingredient: water,
            }),
          ],
        }),
      );

      expect(totals.yieldWeight).toBeCloseTo(2.8, 10);
      expect(totals.targetUseful).toBeCloseTo(2.8, 10);
      expect(totals.plannedPortions).toBe(28);
      expect(totals.leftover).toBe(0);
    });

    it('subreceita contribuinte soma a quantidade informada convertida', () => {
      const sub = baseRevision({
        yieldWeight: 2,
        yieldUnit: Unit.KG,
        items: [
          ingredientItem({
            quantity: 2,
            unit: Unit.KG,
            ingredient: rice,
          }),
        ],
      });
      const totals = computeTotals(
        baseRevision({
          yieldMode: YieldMode.COMPONENT,
          standardPortion: 100,
          items: [
            {
              kind: SheetItemKind.SUBRECIPE,
              base: MeasurementBase.PB,
              quantity: 500,
              unit: Unit.G,
              fc: null,
              fco: null,
              subrecipe: sub,
            },
          ],
        }),
      );

      // Subreceita contribui com parentQuantity = 0,5 kg (não com seu rendimento).
      expect(totals.yieldWeight).toBeCloseTo(0.5, 10);
      expect(totals.plannedPortions).toBe(5);
    });

    it('erro sem contribuintes, soma zero ou DIRECT contribuinte', () => {
      expect(() =>
        computeTotals(
          baseRevision({
            yieldMode: YieldMode.COMPONENT,
            items: [
              ingredientItem({
                base: MeasurementBase.DIRECT,
                quantity: 1,
                unit: Unit.L,
                ingredient: water,
              }),
            ],
          }),
        ),
      ).toThrow(CalculationError);

      expect(() =>
        computeTotals(
          baseRevision({
            yieldMode: YieldMode.COMPONENT,
            items: [],
          }),
        ),
      ).toThrow(CalculationError);

      expect(() =>
        computeTotals(
          baseRevision({
            yieldWeight: 1,
            items: [
              ingredientItem({
                base: MeasurementBase.DIRECT,
                quantity: 1,
                unit: Unit.L,
                yieldRole: YieldRole.CONTRIBUTING,
                ingredient: water,
              }),
            ],
          }),
        ),
      ).toThrow(/direta/i);
    });
  });

  describe('derivação por base', () => {
    it('PL deriva PB = PL × FC e PC = PL × FCo', () => {
      const totals = computeTotals(
        baseRevision({
          yieldWeight: 1,
          items: [
            ingredientItem({
              base: MeasurementBase.PL,
              quantity: 2,
              unit: Unit.KG,
              fc: 1.5,
              fco: 0.8,
              ingredient: chicken,
            }),
          ],
        }),
      );

      expect(totals.items[0]).toMatchObject({
        pb: 3,
        pl: 2,
        pc: 1.6,
        lineCost: 60,
      });
    });

    it('PB deriva PL e PC quando há fatores', () => {
      const totals = computeTotals(
        baseRevision({
          yieldWeight: 1,
          items: [
            ingredientItem({
              base: MeasurementBase.PB,
              quantity: 3,
              unit: Unit.KG,
              fc: 1.5,
              fco: 0.5,
              ingredient: chicken,
            }),
          ],
        }),
      );

      expect(totals.items[0]).toMatchObject({
        pb: 3,
        pl: 2,
        pc: 1,
        lineCost: 60,
      });
    });

    it('PB sem fatores mantém PB e deixa PL/PC nulos', () => {
      const totals = computeTotals(
        baseRevision({
          yieldWeight: 3,
          items: [
            ingredientItem({
              base: MeasurementBase.PB,
              quantity: 3,
              unit: Unit.KG,
              ingredient: chicken,
            }),
          ],
        }),
      );

      expect(totals.items[0]).toMatchObject({ pb: 3, pl: null, pc: null });
    });

    it('PC exige FCo e FC positivos', () => {
      expect(() =>
        computeTotals(
          baseRevision({
            yieldWeight: 1,
            items: [
              ingredientItem({
                base: MeasurementBase.PC,
                quantity: 1,
                unit: Unit.KG,
                fc: null,
                fco: 0.72,
                ingredient: chicken,
              }),
            ],
          }),
        ),
      ).toThrow(CalculationError);

      expect(() =>
        computeTotals(
          baseRevision({
            yieldWeight: 1,
            items: [
              ingredientItem({
                base: MeasurementBase.PC,
                quantity: 1,
                unit: Unit.KG,
                fc: 1.1,
                fco: 0,
                ingredient: chicken,
              }),
            ],
          }),
        ),
      ).toThrow(CalculationError);
    });
  });

  describe('meta, prévia base e erros', () => {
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

    it('prévia base não escala pela plannedPortions da revisão', () => {
      const totals = computeTotals({ ...revision, plannedPortions: 12 });

      expect(totals.targetUseful).toBeCloseTo(3.6, 10);
      expect(totals.scale).toBeCloseTo(1, 10);
      expect(totals.plannedPortions).toBe(12);
      expect(totals.leftover).toBeCloseTo(1.8, 10);
      expect(totals.costTotal).toBeCloseTo(72, 10);
    });

    it('meta em porções escala custo, compra e rendimento', () => {
      const totals = computeTotals(revision, { plannedPortions: 12 });

      expect(totals.targetUseful).toBeCloseTo(1.8, 10);
      expect(totals.scale).toBeCloseTo(0.5, 10);
      expect(totals.plannedPortions).toBe(12);
      expect(totals.leftover).toBe(0);
      expect(totals.costTotal).toBeCloseTo(36, 10);
      expect(totals.costPerPortion).toBeCloseTo(3, 10);
      expect(totals.purchaseNeeds[0].quantity).toBeCloseTo(1.8, 10);
    });

    it('meta em peso deriva porções e sobra da porção padrão', () => {
      const totals = computeTotals(revision, { plannedWeight: 1.85 });

      expect(totals.targetUseful).toBeCloseTo(1.85, 10);
      expect(totals.plannedPortions).toBe(12);
      expect(totals.leftover).toBeCloseTo(0.05, 10);
      expect(totals.scale).toBeCloseTo(1.85 / 3.6, 10);
      expect(totals.costTotal).toBeCloseTo(72 * (1.85 / 3.6), 10);
    });

    it('meta em peso sem porção padrão deixa porções e sobra nulas', () => {
      const totals = computeTotals(
        { ...revision, standardPortion: null },
        { plannedWeight: 1.8 },
      );

      expect(totals.plannedPortions).toBeNull();
      expect(totals.leftover).toBeNull();
      expect(totals.costPerPortion).toBeNull();
    });

    it('sem porção padrão deixa sobra e custo/porção nulos na prévia', () => {
      const totals = computeTotals({
        ...revision,
        standardPortion: null,
      });

      expect(totals.targetUseful).toBeCloseTo(3.6);
      expect(totals.scale).toBeCloseTo(1);
      expect(totals.leftover).toBeNull();
      expect(totals.costPerPortion).toBeNull();
      expect(totals.costTotal).toBeCloseTo(72);
    });

    it('recusa porção zero, sobra negativa de meta e metas duplas', () => {
      expect(() => computeTotals({ ...revision, standardPortion: 0 })).toThrow(
        CalculationError,
      );

      expect(() =>
        computeTotals({
          ...revision,
          yieldWeight: 2,
          plannedPortions: 20,
        }),
      ).toThrow(CalculationError);

      expect(() =>
        computeTotals(revision, { plannedPortions: 12, plannedWeight: 1.8 }),
      ).toThrow(CalculationError);
    });

    it('lança UnitConversionError para dimensões incompatíveis', () => {
      const incompatible = baseRevision({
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

      expect(() => computeTotals(incompatible)).toThrow(UnitConversionError);
      expect(() => computeTotals(incompatible)).toThrow(CalculationError);
    });

    it('lança CalculationError quando não há rendimento em FORMULATION', () => {
      expect(() => computeTotals(baseRevision({}))).toThrow(CalculationError);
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

    expect(mockPrisma.yieldCatalogFactor.findUnique).toHaveBeenNthCalledWith(
      1,
      {
        where: { id: 'f-fc' },
        select: { id: true, fator: true },
      },
    );
    expect(mockPrisma.yieldCatalogFactor.findUnique).toHaveBeenNthCalledWith(
      2,
      {
        where: { id: 'f-fco' },
        select: { id: true, fator: true },
      },
    );

    // PB = 3,6 / 0,72 × 1,1 = 5,5 kg × R$ 5,50 = R$ 30,25.
    expect(result.costTotal).toBeCloseTo(30.25, 6);
    expect(result.purchaseNeeds[0].quantity).toBeCloseTo(5.5, 6);
  });

  it('rejeita fator explícito em item de subreceita na prévia', async () => {
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
      id: 'rev-sub',
      status: RevisionStatus.APPROVED,
      yieldWeight: 4,
      yieldUnit: Unit.KG,
      yieldMode: YieldMode.FORMULATION,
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
          yieldRole: YieldRole.CONTRIBUTING,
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

describe('contributingPcTotal na prévia', () => {
  it('expõe a soma dos PC dos contribuintes convertida para a unidade de rendimento', () => {
    const totals = computeTotals(
      baseRevision({
        yieldWeight: 3.6,
        standardPortion: 150,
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
      }),
    );

    expect(totals.contributingPcTotal).toBeCloseTo(3.6, 10);
  });

  it('retorna null quando não há item contribuinte com PC calculável', () => {
    const totals = computeTotals(
      baseRevision({
        yieldWeight: 1,
        items: [
          ingredientItem({
            base: MeasurementBase.DIRECT,
            quantity: 1,
            unit: Unit.L,
            ingredient: water,
            yieldRole: YieldRole.AUXILIARY,
          }),
        ],
      }),
    );

    expect(totals.contributingPcTotal).toBeNull();
  });
});
