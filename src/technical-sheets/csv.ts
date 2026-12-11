import { MeasurementBase, SheetItemKind, Unit } from '@prisma/client';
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
  standardPortion: number | null;
  portionUnit: Unit;
  plannedPortions: number | null;
  items: CsvRevisionItem[];
  steps: CsvRevisionStep[];
  allergens: CsvRevisionAllergen[];
}

const CSV_SEPARATOR = ';';
const SPECIAL_CHARACTERS = /[;"\n\r]/;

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
 */
export function buildRevisionCsv(
  revision: CsvRevision,
  totals: SheetTotals,
): string {
  const lines: string[] = [
    row(['Ficha', revision.sheet.code, revision.sheet.name]),
    row(['Revisao', revision.revisionNumber, revision.status]),
    row(['Data', (revision.approvedAt ?? revision.createdAt).toISOString()]),
    row(['Rendimento', revision.yieldWeight, revision.yieldUnit]),
    row(['Porcao', revision.standardPortion, revision.portionUnit]),
    row(['Porcoes', revision.plannedPortions]),
    row(['Custo total', totals.costTotal]),
    row(['Custo por porcao', totals.costPerPortion]),
  ];

  for (const item of revision.items) {
    lines.push(
      row([
        'Item',
        item.sortOrder,
        item.kind,
        item.name,
        item.base,
        item.quantity,
        item.unit,
        item.fc,
        item.fco,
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
