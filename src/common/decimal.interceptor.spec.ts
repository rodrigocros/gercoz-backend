import { Prisma } from '@prisma/client';
import { convertDecimals } from './decimal.interceptor';

describe('convertDecimals', () => {
  it('converte Decimal para number em objetos e arrays', () => {
    const value = {
      costPrice: new Prisma.Decimal('2.50'),
      nested: [{ quantity: new Prisma.Decimal('0.125') }],
      name: 'Farinha',
      date: new Date('2026-12-11T00:00:00Z'),
    };

    const result = convertDecimals(value) as any;

    expect(result.costPrice).toBe(2.5);
    expect(result.nested[0].quantity).toBe(0.125);
    expect(result.name).toBe('Farinha');
    expect(result.date).toBeInstanceOf(Date);
    expect(typeof result.costPrice).toBe('number');
  });
});
