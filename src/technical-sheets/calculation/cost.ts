import { LeftoverPolicy } from '@prisma/client';

import { CalculationError } from './units';

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new CalculationError(`${label} must be a finite number`);
  }
}

function assertNonNegative(value: number, label: string): void {
  assertFinite(value, label);
  if (value < 0) {
    throw new CalculationError(`${label} must not be negative`);
  }
}

function assertPositive(value: number, label: string): void {
  assertFinite(value, label);
  if (value <= 0) {
    throw new CalculationError(`${label} must be greater than zero`);
  }
}

/**
 * Cost of a quantity: quantity * unitPrice.
 */
export function costOfQuantity(quantity: number, unitPrice: number): number {
  assertNonNegative(quantity, 'quantity');
  assertNonNegative(unitPrice, 'unitPrice');
  return quantity * unitPrice;
}

/**
 * Custo atribuído às porções conforme a política de sobra.
 * ALL_TO_PORTIONS imputa todo o custo às porções; LEFTOVER_SEPARATE (e o
 * legado DISCOUNT_FROM_COST, que é alias) apropria a sobra separadamente.
 */
export function costAssignedToPortions(
  totalCost: number,
  leftoverPolicy: LeftoverPolicy,
  leftoverValue: number,
): number {
  assertFinite(totalCost, 'totalCost');
  assertFinite(leftoverValue, 'leftoverValue');

  if (
    leftoverPolicy === 'LEFTOVER_SEPARATE' ||
    leftoverPolicy === 'DISCOUNT_FROM_COST'
  ) {
    return totalCost - leftoverValue;
  }

  return totalCost;
}

/**
 * Cost per conforming portion. Only LEFTOVER_SEPARATE (and the legacy
 * DISCOUNT_FROM_COST alias) subtracts the leftover value; ALL_TO_PORTIONS
 * spreads the whole cost over the portions.
 */
export function costPerPortion(
  totalCost: number,
  conformingPortions: number,
  leftoverPolicy: LeftoverPolicy,
  leftoverValue: number,
): number {
  assertFinite(totalCost, 'totalCost');
  assertPositive(conformingPortions, 'conformingPortions');

  return (
    costAssignedToPortions(totalCost, leftoverPolicy, leftoverValue) /
    conformingPortions
  );
}
