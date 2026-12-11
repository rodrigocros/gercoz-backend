import { plainToInstance } from 'class-transformer';
import { ToNumber } from './to-number.transform';

class SampleDto {
  @ToNumber() qty: number;
  @ToNumber() empty?: number;
  @ToNumber() num: number;
}

describe('ToNumber', () => {
  it('converte string com vírgula, string vazia vira undefined e número passa', () => {
    const body = { qty: '1,5', empty: '', num: 2 };
    const dto = plainToInstance(SampleDto, body);
    expect(dto.qty).toBe(1.5);
    expect(dto.empty).toBeUndefined();
    expect(dto.num).toBe(2);
  });

  it('converte string decimal com ponto', () => {
    const dto = plainToInstance(SampleDto, { qty: '2.25', num: 1 });
    expect(dto.qty).toBe(2.25);
  });

  it('trata string só com espaços como ausente', () => {
    const dto = plainToInstance(SampleDto, { qty: '   ', num: 1 });
    expect(dto.qty).toBeUndefined();
  });

  it('preserva string não numérica para o @IsNumber rejeitar', () => {
    const dto = plainToInstance(SampleDto, { qty: 'abc', num: 1 });
    expect(dto.qty).toBe('abc');
  });

  it('preserva valores de outros tipos inalterados', () => {
    const dto = plainToInstance(SampleDto, { qty: true, num: { nested: 1 } });
    expect(dto.qty).toBe(true);
    expect(dto.num).toEqual({ nested: 1 });
  });
});
