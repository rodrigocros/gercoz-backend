import {
  costAssignedToPortions,
  costOfQuantity,
  costPerPortion,
} from './cost';
import { CalculationError } from './units';

describe('costOfQuantity', () => {
  it('multiplica quantidade por preço unitário', () => {
    expect(costOfQuantity(5.5, 20)).toBeCloseTo(110, 6);
  });

  it('aceita preço zero (água, R$ 0,00)', () => {
    expect(costOfQuantity(2, 0)).toBe(0);
  });

  it('rejeita quantidade negativa', () => {
    expect(() => costOfQuantity(-1, 20)).toThrow(CalculationError);
  });

  it('rejeita preço unitário negativo', () => {
    expect(() => costOfQuantity(1, -20)).toThrow(CalculationError);
  });

  it('rejeita preço ausente (null)', () => {
    expect(() => costOfQuantity(1, null as unknown as number)).toThrow(
      CalculationError,
    );
  });
});

describe('costAssignedToPortions', () => {
  it('imputa todo o custo às porções em ALL_TO_PORTIONS', () => {
    expect(costAssignedToPortions(200, 'ALL_TO_PORTIONS', 20)).toBeCloseTo(
      200,
      6,
    );
  });

  it('apropria a sobra separadamente em LEFTOVER_SEPARATE', () => {
    expect(costAssignedToPortions(200, 'LEFTOVER_SEPARATE', 20)).toBeCloseTo(
      180,
      6,
    );
  });

  it('trata DISCOUNT_FROM_COST como alias de LEFTOVER_SEPARATE', () => {
    expect(costAssignedToPortions(200, 'DISCOUNT_FROM_COST', 20)).toBeCloseTo(
      180,
      6,
    );
  });
});

describe('costPerPortion', () => {
  it('rateia o custo integral em ALL_TO_PORTIONS', () => {
    expect(costPerPortion(200, 22, 'ALL_TO_PORTIONS', 20)).toBeCloseTo(
      9.090909,
      5,
    );
  });

  it('desconta o valor da sobra em LEFTOVER_SEPARATE', () => {
    expect(costPerPortion(200, 22, 'LEFTOVER_SEPARATE', 20)).toBeCloseTo(
      8.181818,
      5,
    );
  });

  it('desconta o valor da sobra no alias DISCOUNT_FROM_COST', () => {
    expect(costPerPortion(200, 22, 'DISCOUNT_FROM_COST', 20)).toBeCloseTo(
      8.181818,
      5,
    );
  });

  it('rejeita número de porções conformes não positivo', () => {
    expect(() => costPerPortion(200, 0, 'ALL_TO_PORTIONS', 0)).toThrow(
      CalculationError,
    );
  });
});
