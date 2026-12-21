import { LeftoverPolicy, Unit } from '@prisma/client';
import { costAssignedToPortions } from '../technical-sheets/calculation/cost';
import {
  adherence,
  deviationPortions,
} from '../technical-sheets/calculation/portions';
import { convertQuantity } from '../technical-sheets/calculation/units';

export interface LotConsumptionInput {
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: Unit;
  ingredientUnit: Unit;
  unitPrice: number | null;
}

export interface ConsumptionCost {
  quantityInIngredientUnit: number;
  lineCost: number | null;
}

export interface LotSummaryInput {
  plannedWeight: number | null;
  plannedPortions: number | null;
  actualWeight: number | null;
  actualPortions: number | null;
  rejectedPortions: number | null;
  leftoverWeight: number | null;
  leftoverPolicy: LeftoverPolicy;
  packagingCost: number;
  otherCosts: number;
  consumptions: LotConsumptionInput[];
}

export interface LotSummary {
  plannedWeight: number | null;
  plannedPortions: number | null;
  actualWeight: number | null;
  actualPortions: number | null;
  rejectedPortions: number | null;
  conformingPortions: number | null;
  adherence: number | null;
  deviationPortions: number | null;
  usefulWeight: number | null;
  leftoverWeight: number | null;
  leftoverValue: number;
  costTotal: number;
  costComplete: boolean;
  missingPrices: string[];
  costPerKgUseful: number | null;
  costAssignedToPortions: number | null;
  costPerPortion: number | null;
}

export function consumptionCost(input: LotConsumptionInput): ConsumptionCost {
  const quantityInIngredientUnit = convertQuantity(
    input.quantity,
    input.unit,
    input.ingredientUnit,
  );

  return {
    quantityInIngredientUnit,
    lineCost:
      input.unitPrice === null
        ? null
        : quantityInIngredientUnit * input.unitPrice,
  };
}

export function lotCost(
  consumptions: LotConsumptionInput[],
  packagingCost: number,
  otherCosts: number,
): { costTotal: number; costComplete: boolean; missingPrices: string[] } {
  let costTotal = packagingCost + otherCosts;
  let costComplete = true;
  const missingPrices: string[] = [];

  for (const consumption of consumptions) {
    const { lineCost } = consumptionCost(consumption);
    if (lineCost === null) {
      costComplete = false;
      if (!missingPrices.includes(consumption.ingredientId)) {
        missingPrices.push(consumption.ingredientId);
      }
      continue;
    }
    costTotal += lineCost;
  }

  return { costTotal, costComplete, missingPrices };
}

export function summarizeLot(input: LotSummaryInput): LotSummary {
  const { costTotal, costComplete, missingPrices } = lotCost(
    input.consumptions,
    input.packagingCost,
    input.otherCosts,
  );

  const conformingPortions =
    input.actualPortions === null
      ? null
      : Math.max(input.actualPortions - (input.rejectedPortions ?? 0), 0);

  const adherencePortions =
    input.plannedPortions !== null && input.plannedPortions > 0
      ? input.plannedPortions
      : null;

  const adherenceValue =
    input.actualPortions !== null && adherencePortions !== null
      ? adherence(input.actualPortions, adherencePortions)
      : null;

  const deviationValue =
    input.actualPortions !== null && input.plannedPortions !== null
      ? deviationPortions(input.actualPortions, input.plannedPortions)
      : null;

  const usefulWeight = input.actualWeight ?? input.plannedWeight;
  const costPerKgUseful =
    usefulWeight !== null && usefulWeight > 0
      ? costTotal / usefulWeight
      : null;
  const leftoverValue =
    input.leftoverWeight !== null &&
    input.leftoverWeight > 0 &&
    costPerKgUseful !== null
      ? input.leftoverWeight * costPerKgUseful
      : 0;
  const assigned = costAssignedToPortions(
    costTotal,
    input.leftoverPolicy,
    leftoverValue,
  );
  const perPortion =
    conformingPortions !== null && conformingPortions > 0
      ? assigned / conformingPortions
      : null;

  return {
    plannedWeight: input.plannedWeight,
    plannedPortions: input.plannedPortions,
    actualWeight: input.actualWeight,
    actualPortions: input.actualPortions,
    rejectedPortions: input.rejectedPortions,
    conformingPortions,
    adherence: adherenceValue,
    deviationPortions: deviationValue,
    usefulWeight,
    leftoverWeight: input.leftoverWeight,
    leftoverValue,
    costTotal,
    costComplete,
    missingPrices,
    costPerKgUseful,
    costAssignedToPortions: assigned,
    costPerPortion: perPortion,
  };
}
