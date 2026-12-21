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
  plannedWeight: 3.6,
  plannedPortions: 24,
  actualWeight: 3.3,
  actualPortions: 22,
  rejectedPortions: 0,
  leftoverWeight: 0.3,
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
    yieldMode: 'FORMULATION',
    standardPortion: 150,
    portionUnit: Unit.G,
    plannedPortions: 24,
    leftoverPolicy: LeftoverPolicy.LEFTOVER_SEPARATE,
    approvedAt: new Date('2026-12-01T10:00:00Z'),
  },
  consumptions: [
    {
      id: 'cons-1',
      ingredientId: 'ing-1',
      ingredientName: 'Farinha',
      ingredientUnit: Unit.KG,
      sourceLot: 'LOTE-FORNECEDOR-1',
      quantity: 0.5,
      unit: Unit.KG,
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
    plannedWeight: 3.6,
    plannedPortions: 24,
    actualWeight: 3.3,
    actualPortions: 22,
    rejectedPortions: 0,
    conformingPortions: 22,
    adherence: 22 / 24,
    deviationPortions: -2,
    usefulWeight: 3.3,
    leftoverWeight: 0.3,
    leftoverValue: 10,
    costTotal: 110,
    costComplete: true,
    missingPrices: [],
    costPerKgUseful: 110 / 3.3,
    costAssignedToPortions: 100,
    costPerPortion: 100 / 22,
  },
};

describe('buildOrderCsv', () => {
  it('exporta cabeçalho, totais em pt-BR, consumo e controle', () => {
    const lines = buildOrderCsv(detail).split('\n');

    expect(lines).toContain('Lote;LOTE-1;CLOSED');
    expect(lines).toContain('Ficha;PROT-001;Peito de frango');
    expect(lines).toContain('Revisao;1');
    expect(lines).toContain('Aderencia;91,7%');
    expect(lines).toContain('Desvio porcoes;-2');
    expect(lines).toContain('Rendimento util;3,3;KG');
    expect(lines).toContain('Sobra;0,3;KG;10,00');
    expect(lines).toContain('Custo total;110,00;Completo;true');
    expect(lines).toContain('Custo por kg util;33,33');
    expect(lines).toContain('Custo atribuido as porcoes;100,00');
    expect(lines).toContain('Custo por porcao;4,55');
    expect(lines).toContain('Politica de sobra;LEFTOVER_SEPARATE');
    expect(lines.some((line) => line.startsWith('Consumo;Farinha'))).toBe(
      true,
    );
    expect(lines).toContain(
      'Consumo;Farinha;LOTE-FORNECEDOR-1;0,5;KG;2,5;2026-11-01T00:00:00.000Z;1,25',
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
