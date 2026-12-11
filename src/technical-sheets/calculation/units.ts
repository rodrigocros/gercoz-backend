import { Unit } from '@prisma/client';

/**
 * Base error for every technical-sheet calculation failure.
 * Task 3 (services) imports this from './units'.
 */
export class CalculationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CalculationError';
  }
}

export class UnitConversionError extends CalculationError {
  constructor(message: string) {
    super(message);
    this.name = 'UnitConversionError';
  }
}

export type Dimension = 'MASS' | 'VOLUME' | 'COUNT';

/**
 * Each unit expressed in its dimension's base unit (G, ML, UN).
 */
export const UNIT_TO_BASE: Record<
  Unit,
  { dimension: Dimension; factor: number }
> = {
  [Unit.G]: { dimension: 'MASS', factor: 1 },
  [Unit.KG]: { dimension: 'MASS', factor: 1000 },
  [Unit.ML]: { dimension: 'VOLUME', factor: 1 },
  [Unit.L]: { dimension: 'VOLUME', factor: 1000 },
  [Unit.UN]: { dimension: 'COUNT', factor: 1 },
};

export function dimensionOf(unit: Unit): Dimension {
  const entry = UNIT_TO_BASE[unit];
  if (!entry) {
    throw new UnitConversionError(`Unknown unit: ${unit}`);
  }
  return entry.dimension;
}

export function convertQuantity(
  quantity: number,
  from: Unit,
  to: Unit,
): number {
  const fromEntry = UNIT_TO_BASE[from];
  const toEntry = UNIT_TO_BASE[to];

  if (!fromEntry) {
    throw new UnitConversionError(`Unknown unit: ${from}`);
  }
  if (!toEntry) {
    throw new UnitConversionError(`Unknown unit: ${to}`);
  }
  if (fromEntry.dimension !== toEntry.dimension) {
    throw new UnitConversionError(
      `Cannot convert ${from} to ${to}: incompatible dimensions`,
    );
  }

  return (quantity * fromEntry.factor) / toEntry.factor;
}
