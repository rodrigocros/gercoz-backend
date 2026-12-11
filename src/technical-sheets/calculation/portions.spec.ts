import {
  adherence,
  deviationPortions,
  leftover,
  plannedPortions,
} from './portions';
import { CalculationError } from './units';

describe('plannedPortions', () => {
  it('rounds down the number of portions', () => {
    expect(plannedPortions(3.6, 0.15)).toBe(24);
    expect(plannedPortions(3.5, 0.15)).toBe(23);
  });

  it('rejects a zero portion size', () => {
    expect(() => plannedPortions(3.6, 0)).toThrow(CalculationError);
  });
});

describe('leftover', () => {
  it('computes the leftover for an exact split', () => {
    expect(leftover(3.6, 24, 0.15)).toBeCloseTo(0, 6);
  });

  it('computes the leftover for an inexact split', () => {
    expect(leftover(3.5, 23, 0.15)).toBeCloseTo(0.05, 6);
  });
});

describe('adherence', () => {
  it('computes the adherence ratio', () => {
    expect(adherence(22, 24)).toBeCloseTo(0.916666, 5);
  });

  it('rejects a zero planned value', () => {
    expect(() => adherence(22, 0)).toThrow(CalculationError);
  });
});

describe('deviationPortions', () => {
  it('computes the deviation in portions', () => {
    expect(deviationPortions(22, 24)).toBe(-2);
  });
});
