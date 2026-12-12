import {
  ControlType,
  LeftoverPolicy,
  ProductionStatus,
  RevisionStatus,
  Unit,
} from '@prisma/client';
import { buildOrderCsv } from './production.csv';
import { ProductionOrderDetail } from './production.types';

const detail: ProductionOrderDetail = {
  id: 'order-1',
  restaurantId: 'rest-1',
  code: 'LOTE-1',
  status: ProductionStatus.CLOSED,
  sheetRevisionId: 'rev-1',
  plannedWeight: 3600,
  plannedPortions: 24,
  actualWeight: 3300,
  actualPortions: 22,
  rejectedPortions: 0,
  leftoverWeight: 300,
  leftoverDestination: 'Equipe',
  packagingCost: 0,
  otherCosts: 0,
  equipment: 'Forno',
  program: 'P1',
  gn: null,
  batches: 1,
  shift: 'Manhã',
  team: 'Equipe A',
  startAt: new Date('2026-12-12T10:00:00Z'),
  endAt: new Date('2026-12-12T18:00:00Z'),
  notes: 'Observação; com ponto e vírgula',
  version: 2,
  createdBy: 'user-1',
  closedBy: 'user-1',
  closedAt: new Date('2026-12-12T18:00:00Z'),
  createdAt: new Date('2026-12-12T09:00:00Z'),
  updatedAt: new Date('2026-12-12T18:00:00Z'),
  sheet: { id: 'sheet-1', code: 'PROT-001', name: 'Peito de frango' },
  revision: {
    id: 'rev-1',
    revisionNumber: 1,
    status: RevisionStatus.APPROVED,
    yieldWeight: 3.6,
    yieldUnit: Unit.KG,
    standardPortion: 150,
    portionUnit: Unit.G,
    plannedPortions: 24,
    leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
    approvedAt: new Date('2026-12-01T10:00:00Z'),
  },
  consumptions: [
    {
      id: 'cons-1',
      ingredientId: 'ing-1',
      ingredientName: 'Farinha',
      ingredientUnit: Unit.KG,
      sourceLot: 'LOTE-FORNECEDOR-1',
      quantity: 500,
      unit: Unit.G,
      quantityInIngredientUnit: 0.5,
      unitPrice: 2.5,
      priceValidFrom: new Date('2026-11-01T00:00:00Z'),
      priceMissing: false,
      lineCost: 1.25,
      notes: null,
    },
  ],
  controls: [
    {
      id: 'ctrl-1',
      orderId: 'order-1',
      stepId: null,
      type: ControlType.TEMPERATURE,
      measuredAt: new Date('2026-12-12T12:00:00Z'),
      value: 72,
      unit: 'C',
      limitMin: 70,
      limitMax: 75,
      popRef: null,
      operator: 'Chef',
      action: null,
      notes: null,
    },
  ],
  summary: {
    plannedWeight: 3600,
    plannedPortions: 24,
    actualWeight: 3300,
    actualPortions: 22,
    rejectedPortions: 0,
    conformingPortions: 22,
    adherence: 22 / 24,
    deviationPortions: -2,
    leftoverWeight: 300,
    leftoverValue: 0,
    costTotal: 1.25,
    costComplete: true,
    missingPrices: [],
    costPerPortion: 1.25 / 22,
  },
};

describe('buildOrderCsv', () => {
  it('exporta cabeçalho, consumo e controle', () => {
    const lines = buildOrderCsv(detail).split('\n');

    expect(lines).toContain('Lote;LOTE-1;CLOSED');
    expect(lines).toContain('Ficha;PROT-001;Peito de frango');
    expect(lines).toContain('Revisao;1');
    expect(lines.some((line) => line.startsWith('Aderencia;'))).toBe(true);
    expect(lines.some((line) => line.startsWith('Consumo;Farinha'))).toBe(
      true,
    );
    expect(lines.some((line) => line.startsWith('Controle;TEMPERATURE'))).toBe(
      true,
    );
  });

  it('escapa células com separador', () => {
    expect(buildOrderCsv(detail)).toContain(
      '"Observação; com ponto e vírgula"',
    );
  });

  it('exporta lote sem consumos nem controles', () => {
    const csv = buildOrderCsv({
      ...detail,
      consumptions: [],
      controls: [],
    });

    expect(csv).not.toContain('Consumo;');
    expect(csv).not.toContain('Controle;');
    expect(csv.trim().length).toBeGreaterThan(0);
  });
});
