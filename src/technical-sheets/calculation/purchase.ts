import { MeasurementBase } from '@prisma/client';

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
 * Purchase need for an item measured in PC: PC / FCo * Fc.
 */
export function purchaseNeedFromPc(
  targetPc: number,
  fco: number,
  fc: number,
): number {
  assertFinite(targetPc, 'targetPc');
  assertPositive(fco, 'fco');
  assertPositive(fc, 'fc');
  return (targetPc / fco) * fc;
}

/**
 * Purchase need for a line, according to its measurement base:
 * PB -> netQuantity, PL -> netQuantity * Fc, PC -> netQuantity / FCo * Fc.
 */
export function purchaseNeedForItem(
  netQuantity: number,
  base: MeasurementBase,
  fc: number | null,
  fco: number | null,
): number {
  assertFinite(netQuantity, 'netQuantity');

  switch (base) {
    case 'PB':
      return netQuantity;
    case 'PL':
      if (fc === null) {
        throw new CalculationError('fc is required for PL items');
      }
      assertPositive(fc, 'fc');
      return netQuantity * fc;
    case 'PC':
      if (fco === null) {
        throw new CalculationError('fco is required for PC items');
      }
      if (fc === null) {
        throw new CalculationError('fc is required for PC items');
      }
      assertPositive(fco, 'fco');
      assertPositive(fc, 'fc');
      return (netQuantity / fco) * fc;
    default:
      throw new CalculationError(`Unknown measurement base: ${String(base)}`);
  }
}

/**
 * Scale applied to a revision to reach the target useful quantity.
 */
export function scaleForTarget(
  targetUseful: number,
  revisionYield: number,
): number {
  assertFinite(targetUseful, 'targetUseful');
  assertPositive(revisionYield, 'revisionYield');
  return targetUseful / revisionYield;
}

/**
 * Factor applied to a subrecipe's yield to obtain the parent quantity.
 */
export function subrecipeFactor(
  parentQuantity: number,
  subrecipeYield: number,
): number {
  assertFinite(parentQuantity, 'parentQuantity');
  assertPositive(subrecipeYield, 'subrecipeYield');
  return parentQuantity / subrecipeYield;
}
