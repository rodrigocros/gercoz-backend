import type {
  DeviationStatus,
  ProductionStatus,
  Severity,
} from '@prisma/client';

export interface DeviationEventDetail {
  id: string;
  fromStatus: DeviationStatus | null;
  toStatus: DeviationStatus;
  userId: string;
  userName: string;
  at: Date;
  notes: string | null;
}

export interface DeviationIngredientRef {
  id: string;
  name: string;
  unit: string;
}

export interface DeviationSummary {
  ingredient: DeviationIngredientRef | null;
  id: string;
  code: string;
  status: DeviationStatus;
  severity: Severity;
  requirement: string;
  responsible: string;
  dueAt: Date;
  newDueAt: Date | null;
  openedAt: Date;
  order: { id: string; code: string } | null;
}

export interface DeviationDetail extends Omit<DeviationSummary, 'order'> {
  orderId: string | null;
  ingredientId: string | null;
  order: { id: string; code: string; status: ProductionStatus } | null;
  originStep: string | null;
  impactedQuantity: number | null;
  impactedUnit: string | null;
  description: string;
  containment: string | null;
  cause: string | null;
  correctiveAction: string | null;
  disposition: string | null;
  verificationMethod: string | null;
  verificationResult: string | null;
  verificationPassed: boolean | null;
  evidence: string | null;
  verifiedBy: string | null;
  verifiedAt: Date | null;
  closedAt: Date | null;
  reopenedAt: Date | null;
  version: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  events: DeviationEventDetail[];
}
