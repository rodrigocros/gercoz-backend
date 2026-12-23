import { BadRequestException } from '@nestjs/common';
import { allocateInvoice } from './purchase-invoices.calculation';

describe('allocateInvoice', () => {
  it('rateia frete, impostos e desconto proporcionalmente ao valor bruto', () => {
    const result = allocateInvoice(
      [
        { ingredientId: 'a', quantity: 10, unitPrice: 10 },
        { ingredientId: 'b', quantity: 3, unitPrice: 100 },
      ],
      { freight: 40, taxes: 10, discount: 10 },
    );

    expect(result.grossTotal).toBe(400);
    expect(result.adjustmentTotal).toBe(40);
    expect(result.totalValue).toBe(440);
    expect(result.items.map((item) => item.allocatedAdjustment)).toEqual([
      10, 30,
    ]);
    expect(result.items.map((item) => item.landedTotal)).toEqual([110, 330]);
    expect(result.items[0].landedUnitPrice).toBeCloseTo(11, 10);
    expect(result.items[1].landedUnitPrice).toBeCloseTo(110, 10);
  });

  it('coloca o resíduo de centavos no último item', () => {
    const result = allocateInvoice(
      [
        { ingredientId: 'a', quantity: 1, unitPrice: 100 },
        { ingredientId: 'b', quantity: 1, unitPrice: 100 },
        { ingredientId: 'c', quantity: 1, unitPrice: 100 },
      ],
      { freight: 1 },
    );

    expect(result.items.map((item) => item.allocatedAdjustment)).toEqual([
      0.33, 0.33, 0.34,
    ]);
    expect(result.totalValue).toBe(301);
    expect(
      result.items.reduce((sum, item) => sum + item.landedTotal, 0),
    ).toBeCloseTo(301, 10);
  });

  it('recusa desconto que zera ou inverte o total', () => {
    expect(() =>
      allocateInvoice([{ ingredientId: 'a', quantity: 1, unitPrice: 10 }], {
        discount: 10,
      }),
    ).toThrow(BadRequestException);
  });

  it('recusa nota sem itens', () => {
    expect(() => allocateInvoice([], {})).toThrow(BadRequestException);
  });
});
