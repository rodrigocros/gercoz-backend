import {
  LeftoverPolicy,
  MeasurementBase,
  SheetItemKind,
  Unit,
} from '@prisma/client';

export interface TotalsIngredient {
  id: string;
  name: string;
  unit: Unit;
  costPrice: number | null;
}

export interface TotalsItem {
  kind: SheetItemKind;
  base: MeasurementBase;
  quantity: number;
  unit: Unit;
  fc: number | null;
  fco: number | null;
  ingredient?: TotalsIngredient;
  subrecipe?: TotalsRevision;
}

export interface TargetOverride {
  plannedPortions?: number;
  plannedWeight?: number;
}

export interface TotalsRevision {
  yieldWeight: number | null;
  yieldUnit: Unit;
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

export interface ApprovedRevisionSummary {
  id: string;
  revisionNumber: number;
  sheetId: string;
  sheet: { id: string; code: string; name: string };
  yieldWeight: number | null;
  yieldUnit: Unit;
  standardPortion: number | null;
  portionUnit: Unit;
  plannedPortions: number | null;
  leftoverPolicy: LeftoverPolicy;
  approvedAt: Date | null;
}

export interface SheetTotals {
  targetUseful: number;
  scale: number;
  yieldWeight: number | null;
  yieldUnit: Unit;
  standardPortion: number | null;
  portionUnit: Unit;
  plannedPortions: number | null;
  leftover: number | null;
  costTotal: number;
  costComplete: boolean;
  costPerPortion: number | null;
  purchaseNeeds: PurchaseNeed[];
  missingPrices: string[];
}
