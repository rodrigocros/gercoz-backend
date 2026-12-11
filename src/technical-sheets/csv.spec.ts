import { MeasurementBase, SheetItemKind, Unit } from '@prisma/client';
import { buildRevisionCsv, CsvRevision, escapeCsvField } from './csv';
import { SheetTotals } from './technical-sheets.types';

const totals: SheetTotals = {
  targetUseful: 3.6,
  scale: 1,
  yieldWeight: 3.6,
  yieldUnit: Unit.KG,
  standardPortion: 150,
  portionUnit: Unit.G,
  plannedPortions: 24,
  leftover: 0,
  costTotal: 72,
  costComplete: true,
  costPerPortion: 3,
  purchaseNeeds: [],
  missingPrices: [],
};

const revision: CsvRevision = {
  sheet: { code: 'PROT-001', name: 'Frango; desfiado' },
  revisionNumber: 2,
  status: 'APPROVED',
  approvedAt: new Date('2026-01-02T00:00:00.000Z'),
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  yieldWeight: 3.6,
  yieldUnit: Unit.KG,
  standardPortion: 150,
  portionUnit: Unit.G,
  plannedPortions: 24,
  items: [
    {
      sortOrder: 0,
      kind: SheetItemKind.INGREDIENT,
      name: 'Peito "de" frango',
      base: MeasurementBase.PC,
      quantity: 3.6,
      unit: Unit.KG,
      fc: 1.1,
      fco: 0.72,
    },
  ],
  steps: [
    {
      sortOrder: 0,
      procedure: 'Cozinhar',
      parameter: '100',
      controlPoint: 'C',
      criterion: '10 min',
    },
  ],
  allergens: [{ name: 'Glúten', crossContaminationRisk: false }],
};

describe('escapeCsvField', () => {
  it('envolve em aspas quando o campo contém o separador', () => {
    expect(escapeCsvField('a;b')).toBe('"a;b"');
  });

  it('dobra aspas internas', () => {
    expect(escapeCsvField('a"b')).toBe('"a""b"');
  });

  it('devolve string vazia para null e undefined', () => {
    expect(escapeCsvField(null)).toBe('');
    expect(escapeCsvField(undefined)).toBe('');
  });

  it('preserva números e textos simples', () => {
    expect(escapeCsvField(3.6)).toBe('3.6');
    expect(escapeCsvField('Frango')).toBe('Frango');
  });

  it('envolve em aspas quando há quebra de linha', () => {
    expect(escapeCsvField('a\nb')).toBe('"a\nb"');
  });
});

describe('buildRevisionCsv', () => {
  it('monta as seções fixas e uma linha por item, passo e alergênico', () => {
    const csv = buildRevisionCsv(revision, totals);
    const lines = csv.split('\n');

    expect(lines[0]).toBe('Ficha;PROT-001;"Frango; desfiado"');
    expect(lines[1]).toBe('Revisao;2;APPROVED');
    expect(lines[2]).toBe('Data;2026-01-02T00:00:00.000Z');
    expect(lines[3]).toBe('Rendimento;3.6;KG');
    expect(lines[4]).toBe('Porcao;150;G');
    expect(lines[5]).toBe('Porcoes;24');
    expect(lines[6]).toBe('Custo total;72');
    expect(lines[7]).toBe('Custo por porcao;3');
    expect(lines[8]).toBe(
      'Item;0;INGREDIENT;"Peito ""de"" frango";PC;3.6;KG;1.1;0.72',
    );
    expect(lines[9]).toBe('Passo;0;Cozinhar;100;C;10 min');
    expect(lines[10]).toBe('Alergenico;Glúten;false');
    expect(lines).toHaveLength(11);
  });

  it('usa createdAt quando approvedAt é nulo e deixa células nulas vazias', () => {
    const csv = buildRevisionCsv(
      {
        ...revision,
        approvedAt: null,
        plannedPortions: null,
        items: [],
        steps: [],
        allergens: [],
      },
      { ...totals, costPerPortion: null, plannedPortions: null },
    );
    const lines = csv.split('\n');

    expect(lines[2]).toBe('Data;2026-01-01T00:00:00.000Z');
    expect(lines[5]).toBe('Porcoes;');
    expect(lines[7]).toBe('Custo por porcao;');
  });
});
