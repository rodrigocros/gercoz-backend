import {
  LeftoverPolicy,
  MeasurementBase,
  SheetItemKind,
  Unit,
  YieldMode,
  YieldRole,
} from '@prisma/client';

export interface TotalsIngredient {
  id: string;
  name: string;
  unit: Unit;
  costPrice: number | null;
  priceOrigin?: string | null;
}

export interface TotalsItem {
  kind: SheetItemKind;
  base: MeasurementBase;
  quantity: number;
  unit: Unit;
  fc: number | null;
  fco: number | null;
  yieldRole?: YieldRole;
  ingredient?: TotalsIngredient;
  subrecipe?: TotalsRevision;
}

export interface TargetOverride {
  plannedPortions?: number;
  plannedWeight?: number;
}

export interface TotalsRevision {
  name?: string;
  yieldWeight: number | null;
  /** Soma dos PC dos itens contribuintes, na unidade de rendimento (null sem contribuintes com PC). */
  contributingPcTotal?: number | null;
  yieldUnit: Unit;
  yieldMode?: YieldMode;
  standardPortion: number | null;
  portionUnit: Unit;
  plannedPortions: number | null;
  leftoverPolicy: LeftoverPolicy;
  packagingCost: number;
  otherCosts: number;
  items: TotalsItem[];
}

export interface PurchaseNeed {
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: Unit;
}

export interface TotalsMemoryItem {
  kind: SheetItemKind;
  name: string;
  yieldRole: YieldRole;
  base: MeasurementBase;
  /** Quantidade digitada, na unidade informada no item. */
  inputQuantity: number;
  inputUnit: Unit;
  /** Unidade dos derivados, preço e custo (unidade do insumo ou da subreceita). */
  unit: Unit;
  pb: number | null;
  pl: number | null;
  pc: number | null;
  fc: number | null;
  fco: number | null;
  price: number | null;
  priceOrigin: string | null;
  lineCost: number | null;
  children?: TotalsMemoryItem[];
}

export interface ApprovedRevisionSummary {
  id: string;
  revisionNumber: number;
  sheetId: string;
  sheet: { id: string; code: string; name: string };
  yieldWeight: number | null;
  /** Soma dos PC dos itens contribuintes, na unidade de rendimento (null sem contribuintes com PC). */
  contributingPcTotal?: number | null;
  yieldUnit: Unit;
  yieldMode?: YieldMode;
  standardPortion: number | null;
  portionUnit: Unit;
  plannedPortions: number | null;
  leftoverPolicy: LeftoverPolicy;
  approvedAt: Date | null;
}

export interface SheetTotals {
  targetUseful: number;
  usefulWeight: number;
  scale: number;
  yieldMode: YieldMode;
  yieldWeight: number | null;
  /** Soma dos PC dos itens contribuintes, na unidade de rendimento (null sem contribuintes com PC). */
  contributingPcTotal?: number | null;
  yieldUnit: Unit;
  standardPortion: number | null;
  portionUnit: Unit;
  plannedPortions: number | null;
  leftover: number | null;
  leftoverValue: number;
  costTotal: number;
  costComplete: boolean;
  costPerKgUseful: number | null;
  costAssignedToPortions: number | null;
  costPerPortion: number | null;
  packagingCost: number;
  otherCosts: number;
  purchaseNeeds: PurchaseNeed[];
  missingPrices: string[];
  items: TotalsMemoryItem[];
}
