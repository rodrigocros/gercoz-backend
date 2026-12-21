import {
  formatBrMoney,
  formatBrPercent,
  formatBrQuantity,
} from '../common/csv-number';
import { escapeCsvField } from '../technical-sheets/csv';
import { ProductionOrderDetail } from './production.types';

const CSV_SEPARATOR = ';';

const row = (cells: Array<string | number | null | undefined>) =>
  cells.map(escapeCsvField).join(CSV_SEPARATOR);

export function buildOrderCsv(order: ProductionOrderDetail): string {
  const lines: string[] = [
    row(['Lote', order.code, order.status]),
    row(['Ficha', order.sheet.code, order.sheet.name]),
    row(['Revisao', order.revision.revisionNumber]),
    row([
      'Planejado',
      formatBrQuantity(order.plannedWeight),
      order.plannedPortions ?? '',
    ]),
    row([
      'Realizado',
      formatBrQuantity(order.actualWeight),
      order.actualPortions ?? '',
      order.rejectedPortions ?? '',
    ]),
    row(['Aderencia', formatBrPercent(order.summary.adherence)]),
    row(['Desvio porcoes', order.summary.deviationPortions ?? '']),
    row([
      'Rendimento util',
      formatBrQuantity(order.summary.usefulWeight),
      order.revision.yieldUnit,
    ]),
    row([
      'Sobra',
      formatBrQuantity(order.leftoverWeight),
      order.revision.yieldUnit,
      formatBrMoney(order.summary.leftoverValue),
    ]),
    row([
      'Custo total',
      formatBrMoney(order.summary.costTotal),
      'Completo',
      String(order.summary.costComplete),
    ]),
    row(['Custo por kg util', formatBrMoney(order.summary.costPerKgUseful)]),
    row([
      'Custo atribuido as porcoes',
      formatBrMoney(order.summary.costAssignedToPortions),
    ]),
    row(['Custo por porcao', formatBrMoney(order.summary.costPerPortion)]),
    row(['Politica de sobra', order.revision.leftoverPolicy]),
    row(['Equipe', order.team, 'Equipamento', order.equipment, 'Turno', order.shift]),
    row(['Inicio', order.startAt?.toISOString() ?? null, 'Fim', order.endAt?.toISOString() ?? null]),
    row(['Fechado em', order.closedAt?.toISOString() ?? null, 'Versao', order.version]),
    row(['Observacoes', order.notes]),
  ];

  for (const consumption of order.consumptions) {
    lines.push(
      row([
        'Consumo',
        consumption.ingredientName,
        consumption.sourceLot,
        formatBrQuantity(consumption.quantity),
        consumption.unit,
        formatBrQuantity(consumption.unitPrice),
        consumption.priceValidFrom?.toISOString() ?? null,
        formatBrMoney(consumption.lineCost),
      ]),
    );
  }

  for (const control of order.controls) {
    lines.push(
      row([
        'Controle',
        control.type,
        control.measuredAt.toISOString(),
        formatBrQuantity(control.value),
        control.unit,
        formatBrQuantity(control.limitMin),
        formatBrQuantity(control.limitMax),
        control.operator,
        control.action,
      ]),
    );
  }

  return lines.join('\n');
}
