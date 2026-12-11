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
 * Cost per conforming portion. Only DISCOUNT_FROM_COST subtracts the
 * leftover value; the other policies spread the whole cost over the portions.
 */
export function costPerPortion(
  totalCost: number,
  conformingPortions: number,
  leftoverPolicy: LeftoverPolicy,
  leftoverValue: number,
): number {
  assertFinite(totalCost, 'totalCost');
  assertPositive(conformingPortions, 'conformingPortions');
  assertFinite(leftoverValue, 'leftoverValue');

  if (leftoverPolicy === 'DISCOUNT_FROM_COST') {
    return (totalCost - leftoverValue) / conformingPortions;
  }

  return totalCost / conformingPortions;
}
