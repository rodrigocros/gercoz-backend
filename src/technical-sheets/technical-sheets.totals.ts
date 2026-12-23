import {
  MeasurementBase,
  SheetItemKind,
  YieldMode,
  YieldRole,
} from '@prisma/client';
import { costAssignedToPortions, costOfQuantity } from './calculation/cost';
import { deriveMeasurements, subrecipeFactor } from './calculation/purchase';
import { CalculationError, convertQuantity } from './calculation/units';
import {
  PurchaseNeed,
  SheetTotals,
  TargetOverride,
  TotalsItem,
  TotalsMemoryItem,
  TotalsRevision,
} from './technical-sheets.types';

interface TotalsAccumulator {
  cost: number;
  costComplete: boolean;
  missingPrices: string[];
  purchaseNeeds: Map<string, PurchaseNeed>;
}

/**
 * Ruído de ponto flutuante (ex.: 4.44e-16) não é sobra real: valores
 * desprezíveis viram zero exato na borda da prévia.
 */
const LEFTOVER_EPSILON = 1e-9;

function snapNearZero(value: number): number {
  return Math.abs(value) < LEFTOVER_EPSILON ? 0 : value;
}

/**
 * floor tolerante a ruído de ponto flutuante em divisões como 2.8 / 0.1
 * (27.999999999999996 deve render 28 porções).
 */
function floorWithTolerance(value: number): number {
  return Math.floor(value + LEFTOVER_EPSILON);
}

export function resolveYieldRole(
  item: Pick<TotalsItem, 'base' | 'yieldRole'>,
): YieldRole {
  const role =
    item.yieldRole ??
    (item.base === MeasurementBase.DIRECT
      ? YieldRole.AUXILIARY
      : YieldRole.CONTRIBUTING);
  if (item.base === MeasurementBase.DIRECT && role === YieldRole.CONTRIBUTING) {
    throw new CalculationError(
      'Quantidade direta (DIRECT) não contribui para o rendimento',
    );
  }
  return role;
}

function componentYield(revision: TotalsRevision): number {
  let sum = 0;
  let contributors = 0;

  for (const item of revision.items) {
    if (resolveYieldRole(item) !== YieldRole.CONTRIBUTING) continue;

    if (item.base === MeasurementBase.DIRECT) {
      throw new CalculationError(
        'Quantidade direta (DIRECT) não contribui para o rendimento',
      );
    }

    if (item.kind === SheetItemKind.INGREDIENT) {
      const ingredient = item.ingredient;
      if (!ingredient) {
        throw new CalculationError('Item de insumo sem insumo vinculado');
      }
      const quantity = convertQuantity(
        item.quantity,
        item.unit,
        ingredient.unit,
      );
      const { pc } = deriveMeasurements(item.base, quantity, item.fc, item.fco);
      if (pc === null) {
        throw new CalculationError(
          `Item ${ingredient.name} precisa derivar PC para contribuir com o rendimento`,
        );
      }
      sum += convertQuantity(pc, ingredient.unit, revision.yieldUnit);
      contributors += 1;
      continue;
    }

    const subrecipe = item.subrecipe;
    if (!subrecipe) {
      throw new CalculationError('Item de subreceita sem revisão vinculada');
    }
    // Valida o rendimento da subreceita (inclusive em modo componente).
    resolveBaseYield(subrecipe);
    const parentQuantity = convertQuantity(
      item.quantity,
      item.unit,
      subrecipe.yieldUnit,
    );
    sum += convertQuantity(
      parentQuantity,
      subrecipe.yieldUnit,
      revision.yieldUnit,
    );
    contributors += 1;
  }

  if (contributors === 0) {
    throw new CalculationError(
      'Modo componente exige ao menos um item contribuinte para o rendimento',
    );
  }
  if (!(sum > 0)) {
    throw new CalculationError('Rendimento derivado deve ser maior que zero');
  }
  return sum;
}

/**
 * Rendimento base da revisão: medido em teste (FORMULATION) ou derivado dos
 * itens contribuintes (COMPONENT).
 */
export function resolveBaseYield(revision: TotalsRevision): number {
  const mode = revision.yieldMode ?? YieldMode.FORMULATION;
  if (mode === YieldMode.COMPONENT) return componentYield(revision);

  if (revision.yieldWeight === null || !(revision.yieldWeight > 0)) {
    throw new CalculationError(
      'Rendimento é obrigatório para calcular a prévia',
    );
  }
  return revision.yieldWeight;
}

/**
 * Soma dos PC (na unidade de rendimento) dos itens que contribuem para o
 * rendimento. Itens auxiliares/incorporados e DIRECT não entram.
 */
export function contributingPcTotal(revision: TotalsRevision): number | null {
  let sum = 0;
  let contributors = 0;
  for (const item of revision.items) {
    if (resolveYieldRole(item) !== YieldRole.CONTRIBUTING) continue;
    if (item.kind === SheetItemKind.INGREDIENT) {
      const ingredient = item.ingredient;
      if (!ingredient) continue;
      const quantity = convertQuantity(
        item.quantity,
        item.unit,
        ingredient.unit,
      );
      const { pc } = deriveMeasurements(item.base, quantity, item.fc, item.fco);
      if (pc === null) continue;
      sum += convertQuantity(pc, ingredient.unit, revision.yieldUnit);
      contributors += 1;
      continue;
    }
    const subrecipe = item.subrecipe;
    if (!subrecipe) continue;
    const parentQuantity = convertQuantity(
      item.quantity,
      item.unit,
      subrecipe.yieldUnit,
    );
    sum += convertQuantity(
      parentQuantity,
      subrecipe.yieldUnit,
      revision.yieldUnit,
    );
    contributors += 1;
  }
  return contributors > 0 ? sum : null;
}

function addPurchaseNeed(
  accumulator: TotalsAccumulator,
  ingredient: NonNullable<TotalsItem['ingredient']>,
  quantity: number,
): void {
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
): TotalsMemoryItem {
  const yieldRole = resolveYieldRole(item);

  if (item.kind === SheetItemKind.INGREDIENT) {
    const ingredient = item.ingredient;
    if (!ingredient) {
      throw new CalculationError('Item de insumo sem insumo vinculado');
    }

    const quantityInIngredientUnit = convertQuantity(
      item.quantity * multiplier,
      item.unit,
      ingredient.unit,
    );
    const derived = deriveMeasurements(
      item.base,
      quantityInIngredientUnit,
      item.fc,
      item.fco,
    );
    const costBasis =
      item.base === MeasurementBase.DIRECT
        ? quantityInIngredientUnit
        : derived.pb;
    if (costBasis === null) {
      throw new CalculationError(
        `Não foi possível derivar o PB do item ${ingredient.name}`,
      );
    }

    addPurchaseNeed(accumulator, ingredient, costBasis);

    let lineCost: number | null = null;
    if (ingredient.costPrice === null) {
      accumulator.costComplete = false;
      if (!accumulator.missingPrices.includes(ingredient.id)) {
        accumulator.missingPrices.push(ingredient.id);
      }
    } else {
      lineCost = costOfQuantity(costBasis, ingredient.costPrice);
      accumulator.cost += lineCost;
    }

    return {
      kind: item.kind,
      name: ingredient.name,
      yieldRole,
      base: item.base,
      inputQuantity: item.quantity,
      inputUnit: item.unit,
      unit: ingredient.unit,
      pb: derived.pb,
      pl: derived.pl,
      pc: derived.pc,
      fc: item.fc,
      fco: item.fco,
      price: ingredient.costPrice,
      priceOrigin: ingredient.priceOrigin ?? null,
      lineCost,
    };
  }

  const subrecipe = item.subrecipe;
  if (!subrecipe) {
    throw new CalculationError('Item de subreceita sem revisão vinculada');
  }

  const subrecipeBaseYield = resolveBaseYield(subrecipe);
  const parentQuantity = convertQuantity(
    item.quantity * multiplier,
    item.unit,
    subrecipe.yieldUnit,
  );
  const factor = subrecipeFactor(parentQuantity, subrecipeBaseYield);

  const children = subrecipe.items.map((child) =>
    expandItem(child, factor, accumulator),
  );
  const childrenCostComplete = children.every(
    (child) => child.lineCost !== null,
  );
  const childrenCost = children.reduce(
    (sum, child) => sum + (child.lineCost ?? 0),
    0,
  );
  const extras =
    ((subrecipe.packagingCost ?? 0) + (subrecipe.otherCosts ?? 0)) * factor;
  accumulator.cost += extras;

  return {
    kind: item.kind,
    name: subrecipe.name ?? 'Subreceita',
    yieldRole,
    base: item.base,
    inputQuantity: item.quantity,
    inputUnit: item.unit,
    unit: subrecipe.yieldUnit,
    pb: null,
    pl: null,
    pc: null,
    fc: item.fc,
    fco: item.fco,
    price: null,
    priceOrigin: null,
    lineCost: childrenCostComplete ? childrenCost + extras : null,
    children,
  };
}

/**
 * Monta a prévia de cálculo a partir de uma revisão já resolvida (insumos e
 * subreceitas carregados). Função pura: nenhum acesso a banco ou arredondamento.
 */
export function computeTotals(
  revision: TotalsRevision,
  target?: TargetOverride,
): SheetTotals {
  const hasPortionsTarget = target?.plannedPortions !== undefined;
  const hasWeightTarget = target?.plannedWeight !== undefined;
  if (hasPortionsTarget && hasWeightTarget) {
    throw new CalculationError('Informe porções ou peso, mas não ambos');
  }

  const yieldMode = revision.yieldMode ?? YieldMode.FORMULATION;
  const baseYield = resolveBaseYield(revision);

  const standardPortion = revision.standardPortion;
  if (standardPortion !== null && !(standardPortion > 0)) {
    throw new CalculationError('Porção padrão deve ser maior que zero');
  }
  const portionInYieldUnit =
    standardPortion === null
      ? null
      : convertQuantity(
          standardPortion,
          revision.portionUnit,
          revision.yieldUnit,
        );

  let targetUseful: number;
  let scale: number;
  let plannedPortions: number | null;
  let leftover: number | null;

  if (hasPortionsTarget) {
    if (portionInYieldUnit === null) {
      throw new CalculationError(
        'Porção padrão é obrigatória para meta em porções',
      );
    }
    const portions = target.plannedPortions;
    if (!(portions > 0)) {
      throw new CalculationError(
        'Porções planejadas devem ser maiores que zero',
      );
    }
    targetUseful = convertQuantity(
      portions * standardPortion,
      revision.portionUnit,
      revision.yieldUnit,
    );
    scale = targetUseful / baseYield;
    plannedPortions = portions;
    leftover = 0;
  } else if (hasWeightTarget) {
    const weight = target.plannedWeight;
    if (!(weight > 0)) {
      throw new CalculationError('Peso planejado deve ser maior que zero');
    }
    targetUseful = weight;
    scale = targetUseful / baseYield;
    if (portionInYieldUnit !== null) {
      plannedPortions = floorWithTolerance(targetUseful / portionInYieldUnit);
      leftover = snapNearZero(
        targetUseful - plannedPortions * portionInYieldUnit,
      );
    } else {
      plannedPortions = null;
      leftover = null;
    }
  } else {
    targetUseful = baseYield;
    scale = 1;
    if (portionInYieldUnit === null) {
      plannedPortions = null;
      leftover = null;
    } else {
      const maxPortions = floorWithTolerance(baseYield / portionInYieldUnit);
      if (yieldMode === YieldMode.COMPONENT) {
        plannedPortions = maxPortions;
      } else {
        plannedPortions = revision.plannedPortions ?? maxPortions;
        if (
          plannedPortions * portionInYieldUnit >
          baseYield + LEFTOVER_EPSILON
        ) {
          throw new CalculationError(
            'Porções planejadas excedem o rendimento útil',
          );
        }
      }
      leftover = snapNearZero(baseYield - plannedPortions * portionInYieldUnit);
    }
  }

  if (!(targetUseful > 0)) {
    throw new CalculationError('Meta útil deve ser maior que zero');
  }

  const accumulator: TotalsAccumulator = {
    cost: 0,
    costComplete: true,
    missingPrices: [],
    purchaseNeeds: new Map(),
  };

  const memoryItems = revision.items.map((item) =>
    expandItem(item, scale, accumulator),
  );

  const packagingCost = (revision.packagingCost ?? 0) * scale;
  const otherCosts = (revision.otherCosts ?? 0) * scale;
  const costTotal = accumulator.cost + packagingCost + otherCosts;
  const costPerKgUseful = costTotal / targetUseful;
  const leftoverValue =
    leftover !== null && leftover > 0 ? leftover * costPerKgUseful : 0;
  const assignedCost = costAssignedToPortions(
    costTotal,
    revision.leftoverPolicy,
    leftoverValue,
  );
  const perPortion =
    plannedPortions !== null && plannedPortions > 0
      ? assignedCost / plannedPortions
      : null;

  const pcTotal = contributingPcTotal(revision);

  return {
    targetUseful,
    usefulWeight: targetUseful,
    scale,
    yieldMode,
    yieldWeight: baseYield,
    contributingPcTotal: pcTotal,
    yieldUnit: revision.yieldUnit,
    standardPortion: revision.standardPortion,
    portionUnit: revision.portionUnit,
    plannedPortions,
    leftover,
    leftoverValue,
    costTotal,
    costComplete: accumulator.costComplete,
    costPerKgUseful,
    costAssignedToPortions: assignedCost,
    costPerPortion: perPortion,
    packagingCost,
    otherCosts,
    purchaseNeeds: [...accumulator.purchaseNeeds.values()],
    missingPrices: accumulator.missingPrices,
    items: memoryItems,
  };
}
