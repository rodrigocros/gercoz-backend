import { fc, fco, globalYield } from './factors';
import { CalculationError } from './units';

describe('fc', () => {
  it('computes the correction factor (PB 5.5 / PL 5.0)', () => {
    expect(fc(5.5, 5)).toBeCloseTo(1.1, 6);
  });

  it('rejects a zero denominator', () => {
    expect(() => fc(5.5, 0)).toThrow(CalculationError);
  });
});

describe('fco', () => {
  it('computes the cooking factor (PC 3.6 / PL 5.0)', () => {
    expect(fco(3.6, 5)).toBeCloseTo(0.72, 6);
  });

  it('allows FCo greater than 1 (absorption)', () => {
    expect(fco(1.2, 1)).toBeCloseTo(1.2, 6);
  });

  it('rejects a zero denominator', () => {
    expect(() => fco(3.6, 0)).toThrow(CalculationError);
  });
});

describe('globalYield', () => {
  it('computes the global yield (PC 3.6 / PB 5.5)', () => {
    expect(globalYield(3.6, 5.5)).toBeCloseTo(0.654545, 6);
  });
});
