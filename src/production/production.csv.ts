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
    row(['Planejado', order.plannedWeight, order.plannedPortions]),
    row(['Realizado', order.actualWeight, order.actualPortions, order.rejectedPortions]),
    row(['Aderencia', order.summary.adherence]),
    row(['Desvio porcoes', order.summary.deviationPortions]),
    row(['Sobra', order.leftoverWeight, order.leftoverDestination]),
    row([
      'Custo total',
      order.summary.costTotal,
      'Completo',
      String(order.summary.costComplete),
    ]),
    row(['Custo por porcao', order.summary.costPerPortion]),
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
        consumption.quantity,
        consumption.unit,
        consumption.unitPrice,
        consumption.priceValidFrom?.toISOString() ?? null,
        consumption.lineCost,
      ]),
    );
  }

  for (const control of order.controls) {
    lines.push(
      row([
        'Controle',
        control.type,
        control.measuredAt.toISOString(),
        control.value,
        control.unit,
        control.limitMin,
        control.limitMax,
        control.operator,
        control.action,
      ]),
    );
  }

  return lines.join('\n');
}
