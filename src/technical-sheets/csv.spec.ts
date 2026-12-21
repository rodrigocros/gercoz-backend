import {
  LeftoverPolicy,
  MeasurementBase,
  SheetItemKind,
  Unit,
  YieldMode,
  YieldRole,
} from '@prisma/client';
import { buildRevisionCsv, CsvRevision, escapeCsvField } from './csv';
import { SheetTotals } from './technical-sheets.types';

const totals: SheetTotals = {
  targetUseful: 3.6,
  usefulWeight: 3.6,
  scale: 1,
  yieldMode: YieldMode.FORMULATION,
  yieldWeight: 3.6,
  yieldUnit: Unit.KG,
  standardPortion: 150,
  portionUnit: Unit.G,
  plannedPortions: 24,
  leftover: 0,
  leftoverValue: 0,
  costTotal: 110,
  costComplete: true,
  costPerKgUseful: 110 / 3.6,
  costAssignedToPortions: 110,
  costPerPortion: 110 / 24,
  packagingCost: 0,
  otherCosts: 0,
  purchaseNeeds: [],
  missingPrices: [],
  items: [
    {
      kind: SheetItemKind.INGREDIENT,
      name: 'Peito de frango',
      yieldRole: YieldRole.CONTRIBUTING,
      base: MeasurementBase.PC,
      inputQuantity: 3.6,
      inputUnit: Unit.KG,
      unit: Unit.KG,
      pb: 5.5,
      pl: 5,
      pc: 3.6,
      fc: 1.1,
      fco: 0.72,
      price: 20,
      priceOrigin: 'Fornecedor A',
      lineCost: 110,
    },
  ],
};

const revision: CsvRevision = {
  sheet: { code: 'PROT-001', name: 'Frango; desfiado' },
  revisionNumber: 2,
  status: 'APPROVED',
  approvedAt: new Date('2026-01-02T00:00:00.000Z'),
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  yieldWeight: 3.6,
  yieldUnit: Unit.KG,
  yieldMode: YieldMode.FORMULATION,
  standardPortion: 150,
  portionUnit: Unit.G,
  plannedPortions: 24,
  leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
  items: [
    {
      sortOrder: 0,
      kind: SheetItemKind.INGREDIENT,
      name: 'Peito "de" frango',
      base: MeasurementBase.PC,
      quantity: 3.6,
      unit: Unit.KG,
      yieldRole: YieldRole.CONTRIBUTING,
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
  it('monta seções e linhas de item em pt-BR com derivados', () => {
    const csv = buildRevisionCsv(revision, totals);
    const lines = csv.split('\n');

    expect(lines[0]).toBe('Ficha;PROT-001;"Frango; desfiado"');
    expect(lines[1]).toBe('Revisao;2;APPROVED');
    expect(lines[2]).toBe('Data;2026-01-02T00:00:00.000Z');
    expect(lines[3]).toBe('Modo de rendimento;FORMULATION;Formulacao');
    expect(lines[4]).toBe('Rendimento base;3,6;KG');
    expect(lines[5]).toBe('Meta util;3,6;KG');
    expect(lines[6]).toBe('Escala;1');
    expect(lines[7]).toBe('Porcao;150;G');
    expect(lines[8]).toBe('Porcoes;24');
    expect(lines[9]).toBe('Custo dos insumos;110,00');
    expect(lines[10]).toBe('Embalagem;0,00');
    expect(lines[11]).toBe('Outros custos;0,00');
    expect(lines[12]).toBe('Custo total;110,00');
    expect(lines[13]).toBe('Custo por kg util;30,56');
    expect(lines[14]).toBe('Sobra;0;KG');
    expect(lines[15]).toBe('Valor da sobra;0,00');
    expect(lines[16]).toBe('Custo atribuido as porcoes;110,00');
    expect(lines[17]).toBe('Custo por porcao;4,58');
    expect(lines[18]).toBe(
      'Politica de sobra;ALL_TO_PORTIONS;Tudo em porcoes',
    );
    expect(lines[19]).toBe(
      'Item;0;INGREDIENT;"Peito ""de"" frango";CONTRIBUTING;PC;3,6;KG;KG;1,1;0,72;5,5;5;3,6;20,00;Fornecedor A;110,00',
    );
    expect(lines[20]).toBe('Passo;0;Cozinhar;100;C;10 min');
    expect(lines[21]).toBe('Alergenico;Glúten;false');
    expect(lines).toHaveLength(22);
  });

  it('deixa derivados DIRECT vazios e usa createdAt quando approvedAt é nulo', () => {
    const csv = buildRevisionCsv(
      {
        ...revision,
        approvedAt: null,
        plannedPortions: null,
        items: [
          {
            sortOrder: 0,
            kind: SheetItemKind.INGREDIENT,
            name: 'Água',
            base: MeasurementBase.DIRECT,
            quantity: 2,
            unit: Unit.L,
            yieldRole: YieldRole.AUXILIARY,
            fc: null,
            fco: null,
          },
        ],
        steps: [],
        allergens: [],
      },
      {
        ...totals,
        plannedPortions: null,
        costPerPortion: null,
        items: [
          {
            kind: SheetItemKind.INGREDIENT,
            name: 'Água',
            yieldRole: YieldRole.AUXILIARY,
            base: MeasurementBase.DIRECT,
            inputQuantity: 2,
            inputUnit: Unit.L,
            unit: Unit.L,
            pb: null,
            pl: null,
            pc: null,
            fc: null,
            fco: null,
            price: 0,
            priceOrigin: null,
            lineCost: 0,
          },
        ],
      },
    );
    const lines = csv.split('\n');

    expect(lines[2]).toBe('Data;2026-01-01T00:00:00.000Z');
    expect(lines[8]).toBe('Porcoes;');
    expect(lines[17]).toBe('Custo por porcao;');
    expect(lines[19]).toBe(
      'Item;0;INGREDIENT;Água;AUXILIARY;DIRECT;2;L;L;;;;;;0,00;;0,00',
    );
  });
});
