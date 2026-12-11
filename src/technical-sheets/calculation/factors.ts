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
 * Correction factor: PB / PL.
 */
export function fc(pb: number, pl: number): number {
  assertFinite(pb, 'pb');
  assertPositive(pl, 'pl');
  return pb / pl;
}

/**
 * Cooking factor: PC / PL. Values above 1 are valid (absorption).
 */
export function fco(pc: number, pl: number): number {
  assertFinite(pc, 'pc');
  assertPositive(pl, 'pl');
  return pc / pl;
}

/**
 * Global yield: PC / PB.
 */
export function globalYield(pc: number, pb: number): number {
  assertFinite(pc, 'pc');
  assertPositive(pb, 'pb');
  return pc / pb;
}
