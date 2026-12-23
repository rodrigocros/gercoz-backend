import { BadRequestException } from '@nestjs/common';

export interface InvoiceItemInput {
  ingredientId: string;
  quantity: number;
  unitPrice: number;
}

export interface InvoiceAdjustments {
  freight?: number;
  discount?: number;
  taxes?: number;
}

export interface AllocatedInvoiceItem extends InvoiceItemInput {
  grossValue: number;
  allocatedAdjustment: number;
  landedTotal: number;
  landedUnitPrice: number;
}

export interface InvoiceAllocation {
  items: AllocatedInvoiceItem[];
  grossTotal: number;
  adjustmentTotal: number;
  totalValue: number;
}

const round2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * Rateia frete + impostos - desconto proporcionalmente ao valor bruto de cada
 * item. O resíduo de arredondamento fica no último item para que a soma dos
 * itens seja exatamente o total da nota (em centavos).
 */
export function allocateInvoice(
  items: InvoiceItemInput[],
  adjustments: InvoiceAdjustments = {},
): InvoiceAllocation {
  if (!items.length) {
    throw new BadRequestException('Informe ao menos um item na nota');
  }

  const freight = adjustments.freight ?? 0;
  const discount = adjustments.discount ?? 0;
  const taxes = adjustments.taxes ?? 0;

  for (const [label, value] of [
    ['Frete', freight],
    ['Desconto', discount],
    ['Impostos', taxes],
  ] as const) {
    if (!Number.isFinite(value) || value < 0) {
      throw new BadRequestException(`${label} não pode ser negativo`);
    }
  }

  const grossValues = items.map((item) => {
    if (!(item.quantity > 0)) {
      throw new BadRequestException('Quantidade deve ser maior que zero');
    }
    if (!(item.unitPrice > 0)) {
      throw new BadRequestException('Valor unitário deve ser maior que zero');
    }
    return round2(item.quantity * item.unitPrice);
  });
  const grossTotal = round2(grossValues.reduce((sum, value) => sum + value, 0));
  const adjustmentTotal = round2(freight + taxes - discount);
  const totalValue = round2(grossTotal + adjustmentTotal);
  if (!(totalValue > 0)) {
    throw new BadRequestException(
      'O desconto não pode tornar o total da nota menor ou igual a zero',
    );
  }

  let allocatedSoFar = 0;
  let grossSoFar = 0;
  const allocated = items.map((item, index) => {
    const grossValue = grossValues[index];
    const isLast = index === items.length - 1;
    const allocatedAdjustment = isLast
      ? round2(adjustmentTotal - allocatedSoFar)
      : round2(adjustmentTotal * (grossValue / grossTotal));
    allocatedSoFar = round2(allocatedSoFar + allocatedAdjustment);
    grossSoFar = round2(grossSoFar + grossValue);
    const landedTotal = round2(grossValue + allocatedAdjustment);
    if (!(landedTotal > 0)) {
      throw new BadRequestException(
        'O rateio de desconto deixou um item com total menor ou igual a zero',
      );
    }
    return {
      ...item,
      grossValue,
      allocatedAdjustment,
      landedTotal,
      landedUnitPrice: landedTotal / item.quantity,
    };
  });

  return {
    items: allocated,
    grossTotal,
    adjustmentTotal,
    totalValue: round2(allocatedSoFar + grossTotal),
  };
}
