import { CalculationError } from './units';

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new CalculationError(`${label} must be a finite number`);
  }
}

function assertPositive(value: number, label: string): void {
  assertFinite(value, label);
  if (value <= 0) {
    throw new CalculationError(`${label} must be greater than zero`);
  }
}

/**
 * Whole portions obtainable from the useful weight: floor(useful / portion).
 */
export function plannedPortions(useful: number, portion: number): number {
  assertPositive(useful, 'useful');
  assertPositive(portion, 'portion');
  return Math.floor(useful / portion);
}

/**
 * Weight left after serving `portions` of `portion`: useful - portions * portion.
 */
export function leftover(
  useful: number,
  portions: number,
  portion: number,
): number {
  assertFinite(useful, 'useful');
  assertFinite(portions, 'portions');
  assertPositive(portion, 'portion');
  return useful - portions * portion;
}

/**
 * Adherence ratio: actualPortions / plannedPortions.
 */
export function adherence(
  actualPortions: number,
  plannedPortions: number,
): number {
  assertFinite(actualPortions, 'actualPortions');
  assertPositive(plannedPortions, 'plannedPortions');
  return actualPortions / plannedPortions;
}

/**
 * Deviation in portions: actualPortions - plannedPortions.
 */
export function deviationPortions(
  actualPortions: number,
  plannedPortions: number,
): number {
  assertFinite(actualPortions, 'actualPortions');
  assertFinite(plannedPortions, 'plannedPortions');
  return actualPortions - plannedPortions;
}
