import { costOfQuantity, costPerPortion } from './cost';
import { CalculationError } from './units';

describe('costOfQuantity', () => {
  it('multiplies quantity by unit price', () => {
    expect(costOfQuantity(3.6, 20)).toBeCloseTo(72, 6);
  });

  it('rejects a negative quantity', () => {
    expect(() => costOfQuantity(-1, 20)).toThrow(CalculationError);
  });

  it('rejects a negative unit price', () => {
    expect(() => costOfQuantity(1, -20)).toThrow(CalculationError);
  });
});

describe('costPerPortion', () => {
  it('spreads the whole cost when leftovers go to portions', () => {
    expect(costPerPortion(200, 22, 'ALL_TO_PORTIONS', 0)).toBeCloseTo(
      9.090909,
      5,
    );
  });

  it('discounts the leftover value from the cost', () => {
    expect(costPerPortion(200, 22, 'DISCOUNT_FROM_COST', 20)).toBeCloseTo(
      8.181818,
      5,
    );
  });

  it('keeps the cost untouched when leftovers are separated', () => {
    expect(costPerPortion(200, 22, 'LEFTOVER_SEPARATE', 20)).toBeCloseTo(
      9.090909,
      5,
    );
  });

  it('rejects a non-positive number of conforming portions', () => {
    expect(() => costPerPortion(200, 0, 'ALL_TO_PORTIONS', 0)).toThrow(
      CalculationError,
    );
  });
});
