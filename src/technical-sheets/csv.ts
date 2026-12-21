import { MeasurementBase, SheetItemKind, Unit, YieldMode, YieldRole } from '@prisma/client';
import {
  formatBrFactor,
  formatBrMoney,
  formatBrQuantity,
} from '../common/csv-number';
import { SheetTotals } from './technical-sheets.types';

export interface CsvRevisionItem {
  sortOrder: number;
  kind: SheetItemKind;
  name: string;
  base: MeasurementBase;
  quantity: number;
  unit: Unit;
  fc: number | null;
  fco: number | null;
  yieldRole?: YieldRole;
}

export interface CsvRevisionStep {
  sortOrder: number;
  procedure: string;
  parameter: string | null;
  controlPoint: string | null;
  criterion: string | null;
}

export interface CsvRevisionAllergen {
  name: string;
  crossContaminationRisk: boolean;
}

export interface CsvRevision {
  sheet: { code: string; name: string };
  revisionNumber: number;
  status: string;
  approvedAt: Date | null;
  createdAt: Date;
  yieldWeight: number | null;
  yieldUnit: Unit;
  yieldMode?: YieldMode;
  standardPortion: number | null;
  portionUnit: Unit;
  plannedPortions: number | null;
  leftoverPolicy: string;
  items: CsvRevisionItem[];
  steps: CsvRevisionStep[];
  allergens: CsvRevisionAllergen[];
}

const CSV_SEPARATOR = ';';
const SPECIAL_CHARACTERS = /[;"\n\r]/;

const LEFTOVER_POLICY_LABELS: Record<string, string> = {
  ALL_TO_PORTIONS: 'Tudo em porcoes',
  LEFTOVER_SEPARATE: 'Sobra separada',
  DISCOUNT_FROM_COST: 'Sobra separada',
};

const YIELD_MODE_LABELS: Record<string, string> = {
  FORMULATION: 'Formulacao',
  COMPONENT: 'Componente',
};

/**
 * Escapa uma célula do CSV: aspas quando há separador, aspas ou quebra de
 * linha; aspas internas são dobradas. Nulos viram célula vazia.
 */
export function escapeCsvField(
  value: string | number | null | undefined,
): string {
  if (value === null || value === undefined) return '';

  const text = String(value);
  if (!SPECIAL_CHARACTERS.test(text)) return text;

  return `"${text.replace(/"/g, '""')}"`;
}

function row(cells: Array<string | number | null | undefined>): string {
  return cells.map(escapeCsvField).join(CSV_SEPARATOR);
}

/**
 * Serializa a revisão e os totais calculados no formato de exportação.
 * Números em pt-BR: vírgula decimal e valores monetários com 2 casas.
 */
export function buildRevisionCsv(
  revision: CsvRevision,
  totals: SheetTotals,
): string {
  const ingredientCost = totals.items.reduce(
    (sum, item) => sum + (item.lineCost ?? 0),
    0,
  );

  const lines: string[] = [
    row(['Ficha', revision.sheet.code, revision.sheet.name]),
    row(['Revisao', revision.revisionNumber, revision.status]),
    row(['Data', (revision.approvedAt ?? revision.createdAt).toISOString()]),
    row([
      'Modo de rendimento',
      revision.yieldMode ?? totals.yieldMode,
      YIELD_MODE_LABELS[revision.yieldMode ?? totals.yieldMode] ?? '',
    ]),
    row([
      'Rendimento base',
      formatBrQuantity(totals.yieldWeight),
      revision.yieldUnit,
    ]),
    row(['Meta util', formatBrQuantity(totals.usefulWeight), revision.yieldUnit]),
    row(['Escala', formatBrFactor(totals.scale)]),
    row([
      'Porcao',
      formatBrQuantity(revision.standardPortion),
      revision.portionUnit,
    ]),
    row(['Porcoes', totals.plannedPortions ?? '']),
    row(['Custo dos insumos', formatBrMoney(ingredientCost)]),
    row(['Embalagem', formatBrMoney(totals.packagingCost)]),
    row(['Outros custos', formatBrMoney(totals.otherCosts)]),
    row(['Custo total', formatBrMoney(totals.costTotal)]),
    row(['Custo por kg util', formatBrMoney(totals.costPerKgUseful)]),
    row(['Sobra', formatBrQuantity(totals.leftover), revision.yieldUnit]),
    row(['Valor da sobra', formatBrMoney(totals.leftoverValue)]),
    row([
      'Custo atribuido as porcoes',
      formatBrMoney(totals.costAssignedToPortions),
    ]),
    row(['Custo por porcao', formatBrMoney(totals.costPerPortion)]),
    row([
      'Politica de sobra',
      revision.leftoverPolicy,
      LEFTOVER_POLICY_LABELS[revision.leftoverPolicy] ?? '',
    ]),
  ];

  for (const [index, item] of revision.items.entries()) {
    const memory = totals.items[index];
    lines.push(
      row([
        'Item',
        item.sortOrder,
        item.kind,
        item.name,
        memory?.yieldRole ?? item.yieldRole ?? '',
        item.base,
        formatBrQuantity(item.quantity),
        item.unit,
        memory?.unit ?? '',
        formatBrFactor(item.fc),
        formatBrFactor(item.fco),
        memory?.base === MeasurementBase.DIRECT
          ? ''
          : formatBrQuantity(memory?.pb),
        memory?.base === MeasurementBase.DIRECT
          ? ''
          : formatBrQuantity(memory?.pl),
        memory?.base === MeasurementBase.DIRECT
          ? ''
          : formatBrQuantity(memory?.pc),
        formatBrMoney(memory?.price),
        memory?.priceOrigin ?? '',
        formatBrMoney(memory?.lineCost),
      ]),
    );
  }

  for (const step of revision.steps) {
    lines.push(
      row([
        'Passo',
        step.sortOrder,
        step.procedure,
        step.parameter,
        step.controlPoint,
        step.criterion,
      ]),
    );
  }

  for (const allergen of revision.allergens) {
    lines.push(
      row([
        'Alergenico',
        allergen.name,
        String(allergen.crossContaminationRisk),
      ]),
    );
  }

  return lines.join('\n');
}
