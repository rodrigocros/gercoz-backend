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

  it('preserva instâncias de classes (Buffer, Date, classe própria) sem recursão', () => {
    class Custom {
      value = 'inner';
      nested = { price: new Prisma.Decimal('9.99') };
    }

    const buffer = Buffer.from('abc');
    const date = new Date('2026-12-11T00:00:00Z');
    const custom = new Custom();

    const value = { buffer, date, custom };

    const result = convertDecimals(value) as any;

    expect(result.buffer).toBe(buffer);
    expect(Buffer.isBuffer(result.buffer)).toBe(true);
    expect(result.date).toBe(date);
    expect(result.date).toBeInstanceOf(Date);
    // A instância de classe deve ser devolvida intacta, sem converter o Decimal aninhado.
    expect(result.custom).toBe(custom);
    expect(result.custom.nested.price).toBeInstanceOf(Prisma.Decimal);
  });

  it('preserva Map e outros não-objetos simples', () => {
    const map = new Map([['costPrice', new Prisma.Decimal('3.14')]]);
    const result = convertDecimals({ map }) as any;

    expect(result.map).toBe(map);
    expect(map.get('costPrice')).toBeInstanceOf(Prisma.Decimal);
  });
});
