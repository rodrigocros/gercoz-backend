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

function requirePositiveFactor(
  value: number | null | undefined,
  label: string,
): number {
  if (value === null || value === undefined) {
    throw new CalculationError(`${label} is required`);
  }
  assertPositive(value, label);
  return value;
}

function optionalPositiveFactor(
  value: number | null | undefined,
  label: string,
): number | null {
  if (value === null || value === undefined) return null;
  assertPositive(value, label);
  return value;
}

export interface DerivedMeasurements {
  pb: number | null;
  pl: number | null;
  pc: number | null;
}

/**
 * Deriva PB, PL e PC a partir da base informada (tabela da seção 10).
 * DIRECT não deriva pesos (água, óleo, sal e afins).
 */
export function deriveMeasurements(
  base: MeasurementBase,
  quantity: number,
  fc: number | null,
  fco: number | null,
): DerivedMeasurements {
  assertFinite(quantity, 'quantity');
  if (quantity < 0) {
    throw new CalculationError('quantity must not be negative');
  }

  switch (base) {
    case MeasurementBase.PB: {
      const fcValid = optionalPositiveFactor(fc, 'fc');
      const fcoValid = optionalPositiveFactor(fco, 'fco');
      const pb = quantity;
      const pl = fcValid === null ? null : pb / fcValid;
      const pc = pl !== null && fcoValid !== null ? pl * fcoValid : null;
      return { pb, pl, pc };
    }
    case MeasurementBase.PL: {
      const fcValid = requirePositiveFactor(fc, 'fc');
      const fcoValid = optionalPositiveFactor(fco, 'fco');
      const pl = quantity;
      const pb = pl * fcValid;
      const pc = fcoValid === null ? null : pl * fcoValid;
      return { pb, pl, pc };
    }
    case MeasurementBase.PC: {
      const fcoValid = requirePositiveFactor(fco, 'fco');
      const fcValid = requirePositiveFactor(fc, 'fc');
      const pc = quantity;
      const pl = pc / fcoValid;
      const pb = pl * fcValid;
      return { pb, pl, pc };
    }
    case MeasurementBase.DIRECT:
      return { pb: null, pl: null, pc: null };
    default:
      throw new CalculationError(`Unknown measurement base: ${String(base)}`);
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
 * Purchase need for a line, according to its measurement base. Uses the same
 * quantity as the cost: PB for PB/PL/PC and the direct quantity for DIRECT.
 */
export function purchaseNeedForItem(
  netQuantity: number,
  base: MeasurementBase,
  fc: number | null,
  fco: number | null,
): number {
  assertFinite(netQuantity, 'netQuantity');

  if (base === MeasurementBase.DIRECT) return netQuantity;

  const { pb } = deriveMeasurements(base, netQuantity, fc, fco);
  if (pb === null) return netQuantity;
  return pb;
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
