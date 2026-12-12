import { SheetItemKind } from '@prisma/client';
import { costOfQuantity, costPerPortion } from './calculation/cost';
import { leftover as calculateLeftover } from './calculation/portions';
import {
  purchaseNeedForItem,
  scaleForTarget,
  subrecipeFactor,
} from './calculation/purchase';
import { CalculationError, convertQuantity } from './calculation/units';
import {
  PurchaseNeed,
  SheetTotals,
  TargetOverride,
  TotalsItem,
  TotalsRevision,
} from './technical-sheets.types';

interface TotalsAccumulator {
  cost: number;
  costComplete: boolean;
  missingPrices: string[];
  purchaseNeeds: Map<string, PurchaseNeed>;
}

function resolveTargetUseful(
  revision: TotalsRevision,
  target?: TargetOverride,
): number {
  if (target?.plannedPortions !== undefined) {
    if (revision.standardPortion === null) {
      throw new CalculationError(
        'Porção padrão é obrigatória para meta em porções',
      );
    }
    return convertQuantity(
      target.plannedPortions * revision.standardPortion,
      revision.portionUnit,
      revision.yieldUnit,
    );
  }

  if (target?.plannedWeight !== undefined) {
    return target.plannedWeight;
  }

  if (revision.plannedPortions !== null && revision.standardPortion !== null) {
    return convertQuantity(
      revision.plannedPortions * revision.standardPortion,
      revision.portionUnit,
      revision.yieldUnit,
    );
  }

  if (revision.yieldWeight !== null) {
    return revision.yieldWeight;
  }

  throw new CalculationError(
    'Rendimento ou porções planejadas são obrigatórios para calcular a prévia',
  );
}

function resolveLeftover(revision: TotalsRevision): number | null {
  if (
    revision.yieldWeight === null ||
    revision.standardPortion === null ||
    revision.plannedPortions === null
  ) {
    return null;
  }

  const portionInYieldUnit = convertQuantity(
    revision.standardPortion,
    revision.portionUnit,
    revision.yieldUnit,
  );

  return calculateLeftover(
    revision.yieldWeight,
    revision.plannedPortions,
    portionInYieldUnit,
  );
}

/**
 * Ruído de ponto flutuante (ex.: 4.44e-16) não é sobra real: valores
 * desprezíveis viram zero exato na borda da prévia.
 */
const LEFTOVER_EPSILON = 1e-9;

function snapNearZero(value: number): number {
  return Math.abs(value) < LEFTOVER_EPSILON ? 0 : value;
}

function addPurchaseNeed(
  accumulator: TotalsAccumulator,
  item: TotalsItem,
  quantity: number,
): void {
  const ingredient = item.ingredient;
  if (!ingredient) return;

  const existing = accumulator.purchaseNeeds.get(ingredient.id);
  if (existing) {
    existing.quantity += quantity;
    return;
  }

  accumulator.purchaseNeeds.set(ingredient.id, {
    ingredientId: ingredient.id,
    ingredientName: ingredient.name,
    quantity,
    unit: ingredient.unit,
  });
}

function expandItem(
  item: TotalsItem,
  multiplier: number,
  accumulator: TotalsAccumulator,
): void {
  if (item.kind === SheetItemKind.INGREDIENT) {
    const ingredient = item.ingredient;
    if (!ingredient) {
      throw new CalculationError('Item de insumo sem insumo vinculado');
    }

    const netQuantity = convertQuantity(
      item.quantity * multiplier,
      item.unit,
      ingredient.unit,
    );
    const purchaseQuantity = purchaseNeedForItem(
      netQuantity,
      item.base,
      item.fc,
      item.fco,
    );
    addPurchaseNeed(accumulator, item, purchaseQuantity);

    if (ingredient.costPrice === null) {
      accumulator.costComplete = false;
      if (!accumulator.missingPrices.includes(ingredient.id)) {
        accumulator.missingPrices.push(ingredient.id);
      }
      return;
    }

    accumulator.cost += costOfQuantity(netQuantity, ingredient.costPrice);
    return;
  }

  const subrecipe = item.subrecipe;
  if (!subrecipe) {
    throw new CalculationError('Item de subreceita sem revisão vinculada');
  }
  if (subrecipe.yieldWeight === null) {
    throw new CalculationError(
      'Subreceita precisa de rendimento para calcular',
    );
  }

  const parentQuantity = convertQuantity(
    item.quantity * multiplier,
    item.unit,
    subrecipe.yieldUnit,
  );
  const factor = subrecipeFactor(parentQuantity, subrecipe.yieldWeight);

  for (const child of subrecipe.items) {
    expandItem(child, factor, accumulator);
  }
}

/**
 * Monta a prévia de cálculo a partir de uma revisão já resolvida (insumos e
 * subreceitas carregados). Função pura: nenhum acesso a banco ou arredondamento.
 */
export function computeTotals(
  revision: TotalsRevision,
  target?: TargetOverride,
): SheetTotals {
  const targetUseful = resolveTargetUseful(revision, target);
  if (revision.yieldWeight === null) {
    throw new CalculationError(
      'Rendimento é obrigatório para calcular a prévia',
    );
  }

  const scale = scaleForTarget(targetUseful, revision.yieldWeight);
  const accumulator: TotalsAccumulator = {
    cost: 0,
    costComplete: true,
    missingPrices: [],
    purchaseNeeds: new Map(),
  };

  for (const item of revision.items) {
    expandItem(item, scale, accumulator);
  }

  const costTotal =
    accumulator.cost + revision.packagingCost + revision.otherCosts;
  const rawLeftover = resolveLeftover(revision);
  const leftover = rawLeftover === null ? null : snapNearZero(rawLeftover);
  const leftoverValue =
    leftover !== null && leftover > 0
      ? leftover * (costTotal / revision.yieldWeight)
      : 0;
  const effectivePortions =
    target?.plannedPortions ??
    (target?.plannedWeight !== undefined ? null : revision.plannedPortions);
  const perPortion = effectivePortions
    ? costPerPortion(
        costTotal,
        effectivePortions,
        revision.leftoverPolicy,
        leftoverValue,
      )
    : null;

  return {
    targetUseful,
    scale,
    yieldWeight: revision.yieldWeight,
    yieldUnit: revision.yieldUnit,
    standardPortion: revision.standardPortion,
    portionUnit: revision.portionUnit,
    plannedPortions: effectivePortions,
    leftover,
    costTotal,
    costComplete: accumulator.costComplete,
    costPerPortion: perPortion,
    purchaseNeeds: [...accumulator.purchaseNeeds.values()],
    missingPrices: accumulator.missingPrices,
  };
}
