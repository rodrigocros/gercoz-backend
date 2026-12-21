import { LeftoverPolicy, Unit } from '@prisma/client';
import { CalculationError } from '../technical-sheets/calculation/units';
import {
  consumptionCost,
  lotCost,
  LotConsumptionInput,
  LotSummaryInput,
  summarizeLot,
} from './production.calculation';

const item = (
  overrides: Partial<LotConsumptionInput> = {},
): LotConsumptionInput => ({
  ingredientId: 'ing-1',
  ingredientName: 'Farinha',
  quantity: 500,
  unit: Unit.G,
  ingredientUnit: Unit.KG,
  unitPrice: 2.5,
  ...overrides,
});

describe('consumptionCost', () => {
  it('converte para a unidade do insumo e multiplica pelo preço', () => {
    expect(consumptionCost(item())).toEqual({
      quantityInIngredientUnit: 0.5,
      lineCost: 1.25,
    });
  });

  it('recusa massa ↔ volume', () => {
    expect(() => consumptionCost(item({ unit: Unit.L }))).toThrow(
      CalculationError,
    );
  });

  it('preço ausente não vira zero', () => {
    expect(consumptionCost(item({ unitPrice: null })).lineCost).toBeNull();
  });

  it('preço zero é preço válido', () => {
    expect(consumptionCost(item({ unitPrice: 0 })).lineCost).toBe(0);
  });
});

describe('lotCost', () => {
  it('soma precificados, soma custos fixos e denuncia preço ausente', () => {
    const result = lotCost(
      [
        item(),
        item({ ingredientId: 'ing-2', ingredientName: 'Sal', unitPrice: null }),
      ],
      10,
      5,
    );

    expect(result.costTotal).toBe(16.25);
    expect(result.costComplete).toBe(false);
    expect(result.missingPrices).toEqual(['ing-2']);
  });

  it('preço zero não é preço ausente', () => {
    expect(lotCost([item({ unitPrice: 0 })], 0, 0)).toEqual({
      costTotal: 0,
      costComplete: true,
      missingPrices: [],
    });
  });
});

describe('summarizeLot', () => {
  // Uma linha de 80 kg a R$ 2,50/kg = R$ 200,00 de custo real.
  const base = (
    overrides: Partial<LotSummaryInput> = {},
  ): LotSummaryInput => ({
    plannedWeight: 3600,
    plannedPortions: 24,
    actualWeight: 3300,
    actualPortions: 22,
    rejectedPortions: 0,
    leftoverWeight: null,
    leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
    packagingCost: 0,
    otherCosts: 0,
    consumptions: [
      item({ quantity: 80_000, unit: Unit.G, ingredientUnit: Unit.KG }),
    ],
    ...overrides,
  });

  it('calcula aderência, desvio, custo/kg útil e custo por porção do cenário do spec', () => {
    const summary = summarizeLot(base());

    expect(summary.adherence).toBeCloseTo(22 / 24, 10);
    expect(summary.deviationPortions).toBe(-2);
    expect(summary.conformingPortions).toBe(22);
    expect(summary.usefulWeight).toBe(3300);
    expect(summary.costPerKgUseful).toBeCloseTo(200 / 3300, 10);
    expect(summary.costAssignedToPortions).toBeCloseTo(200, 10);
    expect(summary.costPerPortion).toBeCloseTo(200 / 22, 10);
  });

  it('usa plannedWeight como rendimento útil quando não há peso real', () => {
    const summary = summarizeLot(
      base({ actualWeight: null, actualPortions: null }),
    );

    expect(summary.usefulWeight).toBe(3600);
    expect(summary.costPerKgUseful).toBeCloseTo(200 / 3600, 10);
  });

  it('usa porções conformes descontando rejeitadas', () => {
    const summary = summarizeLot(
      base({ actualPortions: 24, rejectedPortions: 2 }),
    );

    expect(summary.conformingPortions).toBe(22);
    expect(summary.costPerPortion).toBeCloseTo(200 / 22, 10);
  });

  it('sem porção conforme não divide por zero', () => {
    const summary = summarizeLot(
      base({ actualPortions: 2, rejectedPortions: 2 }),
    );

    expect(summary.conformingPortions).toBe(0);
    expect(summary.costPerPortion).toBeNull();
  });

  it('LEFTOVER_SEPARATE e DISCOUNT_FROM_COST abatem o valor da sobra', () => {
    const leftoverValue = 300 * (200 / 3300);
    for (const policy of [
      LeftoverPolicy.LEFTOVER_SEPARATE,
      LeftoverPolicy.DISCOUNT_FROM_COST,
    ]) {
      const discounted = summarizeLot(
        base({ leftoverWeight: 300, leftoverPolicy: policy }),
      );
      expect(discounted.leftoverValue).toBeCloseTo(leftoverValue, 10);
      expect(discounted.costAssignedToPortions).toBeCloseTo(
        200 - leftoverValue,
        10,
      );
      expect(discounted.costPerPortion).toBeCloseTo(
        (200 - leftoverValue) / 22,
        10,
      );
    }

    const allToPortions = summarizeLot(base({ leftoverWeight: 300 }));
    expect(allToPortions.leftoverValue).toBeCloseTo(leftoverValue, 10);
    expect(allToPortions.costAssignedToPortions).toBeCloseTo(200, 10);
    expect(allToPortions.costPerPortion).toBeCloseTo(200 / 22, 10);
  });

  it('sem planejado não inventa aderência nem desvio', () => {
    const summary = summarizeLot(
      base({ plannedPortions: null, plannedWeight: null }),
    );

    expect(summary.adherence).toBeNull();
    expect(summary.deviationPortions).toBeNull();
  });
});
