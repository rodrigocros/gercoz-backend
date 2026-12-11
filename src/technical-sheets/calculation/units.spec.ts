import { Unit } from '@prisma/client';
import { UnitConversionError, convertQuantity, dimensionOf } from './units';

describe('convertQuantity', () => {
  it('converts grams to kilograms', () => {
    expect(convertQuantity(150, Unit.G, Unit.KG)).toBeCloseTo(0.15, 6);
  });

  it('converts kilograms to grams', () => {
    expect(convertQuantity(0.15, Unit.KG, Unit.G)).toBeCloseTo(150, 6);
  });

  it('converts liters to milliliters', () => {
    expect(convertQuantity(1.5, Unit.L, Unit.ML)).toBeCloseTo(1500, 6);
  });

  it('keeps quantities in the same unit unchanged', () => {
    expect(convertQuantity(2, Unit.UN, Unit.UN)).toBe(2);
  });

  it('rejects conversions between mass and volume', () => {
    expect(() => convertQuantity(1, Unit.KG, Unit.L)).toThrow(
      UnitConversionError,
    );
  });

  it('rejects conversions between count and mass', () => {
    expect(() => convertQuantity(1, Unit.UN, Unit.G)).toThrow(
      UnitConversionError,
    );
  });
});

describe('dimensionOf', () => {
  it('maps mass units', () => {
    expect(dimensionOf(Unit.G)).toBe('MASS');
  });

  it('maps volume units', () => {
    expect(dimensionOf(Unit.ML)).toBe('VOLUME');
  });

  it('maps count units', () => {
    expect(dimensionOf(Unit.UN)).toBe('COUNT');
  });
});
