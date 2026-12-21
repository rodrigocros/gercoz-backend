import {
  ControlType,
  LeftoverPolicy,
  ProductionStatus,
  RevisionStatus,
  Unit,
} from '@prisma/client';
import type { DeviationStatus, Severity } from '@prisma/client';
import { LotSummary } from './production.calculation';

export interface ProductionOrderDetail {
  id: string;
  restaurantId: string;
  code: string;
  status: ProductionStatus;
  sheetRevisionId: string;
  plannedWeight: number | null;
  plannedPortions: number | null;
  actualWeight: number | null;
  actualPortions: number | null;
  rejectedPortions: number | null;
  leftoverWeight: number | null;
  leftoverDestination: string | null;
  packagingCost: number | null;
  otherCosts: number | null;
  equipment: string | null;
  program: string | null;
  gn: string | null;
  batches: number | null;
  shift: string | null;
  team: string | null;
  startAt: Date | null;
  endAt: Date | null;
  notes: string | null;
  version: number;
  createdBy: string;
  closedBy: string | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  sheet: { id: string; code: string; name: string };
  revision: {
    id: string;
    revisionNumber: number;
    status: RevisionStatus;
    yieldWeight: number | null;
    yieldUnit: Unit;
    yieldMode?: 'FORMULATION' | 'COMPONENT';
    standardPortion: number | null;
    portionUnit: Unit;
    plannedPortions: number | null;
    leftoverPolicy: LeftoverPolicy;
    approvedAt: Date | null;
  };
  consumptions: ProductionConsumptionDetail[];
  controls: ProductionControlDetail[];
  summary: LotSummary;
  deviations?: ProductionOrderDeviation[];
}

export interface ProductionOrderDeviation {
  id: string;
  code: string;
  status: DeviationStatus;
  severity: Severity;
  requirement: string;
  openedAt: Date;
}

export interface ProductionConsumptionDetail {
  id: string;
  ingredientId: string;
  ingredientName: string;
  ingredientUnit: Unit;
  sourceLot: string | null;
  quantity: number;
  unit: Unit;
  quantityInIngredientUnit: number;
  unitPrice: number | null;
  priceValidFrom: Date | null;
  priceMissing: boolean;
  lineCost: number | null;
  notes: string | null;
}

export interface ProductionControlDetail {
  id: string;
  orderId: string;
  stepId: string | null;
  type: ControlType;
  measuredAt: Date;
  value: number;
  unit: string;
  limitMin: number | null;
  limitMax: number | null;
  popRef: string | null;
  operator: string | null;
  action: string | null;
  notes: string | null;
}
