import {
  purchaseNeedForItem,
  purchaseNeedFromPc,
  scaleForTarget,
  subrecipeFactor,
} from './purchase';
import { CalculationError } from './units';

describe('purchaseNeedFromPc', () => {
  it('computes the purchase need from the cooked quantity', () => {
    expect(purchaseNeedFromPc(9, 0.72, 1.1)).toBeCloseTo(13.75, 6);
  });
});

describe('purchaseNeedForItem', () => {
  it('uses the net quantity directly for PB', () => {
    expect(purchaseNeedForItem(2, 'PB', 1.1, 0.72)).toBeCloseTo(2, 6);
  });

  it('applies fc for PL', () => {
    expect(purchaseNeedForItem(2, 'PL', 1.1, 0.72)).toBeCloseTo(2.2, 6);
  });

  it('applies fc/fco for PC', () => {
    expect(purchaseNeedForItem(2, 'PC', 1.1, 0.72)).toBeCloseTo(3.055555, 5);
  });

  it('rejects a missing fc for PL', () => {
    expect(() => purchaseNeedForItem(2, 'PL', null, 0.72)).toThrow(
      CalculationError,
    );
  });

  it('rejects a missing fco for PC', () => {
    expect(() => purchaseNeedForItem(2, 'PC', 1.1, null)).toThrow(
      CalculationError,
    );
  });
});

describe('scaleForTarget', () => {
  it('computes the scale to hit a target useful quantity', () => {
    expect(scaleForTarget(3.3, 3.6)).toBeCloseTo(0.916666, 5);
  });

  it('rejects a zero revision yield', () => {
    expect(() => scaleForTarget(3.3, 0)).toThrow(CalculationError);
  });
});

describe('subrecipeFactor', () => {
  it('computes the subrecipe factor', () => {
    expect(subrecipeFactor(1, 4)).toBeCloseTo(0.25, 6);
  });

  it('rejects a zero subrecipe yield', () => {
    expect(() => subrecipeFactor(1, 0)).toThrow(CalculationError);
  });
});
