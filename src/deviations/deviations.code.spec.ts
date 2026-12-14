import { buildDeviationCode } from './deviations.code';

describe('buildDeviationCode', () => {
  it('começa em 0001 quando não há código no ano', () => {
    expect(buildDeviationCode(2026, [])).toBe('DV-2026-0001');
  });

  it('incrementa o maior código do ano, ignorando lacunas', () => {
    expect(
      buildDeviationCode(2026, ['DV-2026-0007', 'DV-2026-0002', 'DV-2026-0005']),
    ).toBe('DV-2026-0008');
  });

  it('reinicia no ano seguinte', () => {
    expect(buildDeviationCode(2027, ['DV-2026-0012'])).toBe('DV-2027-0001');
  });

  it('ignora códigos malformados e de outro prefixo', () => {
    expect(
      buildDeviationCode(2026, ['LOTE-1', 'DV-2026-XYZ', 'DV-26-0009', 'DV-2026-0003']),
    ).toBe('DV-2026-0004');
  });

  it('passa de 9999 sem truncar a sequência', () => {
    expect(buildDeviationCode(2026, ['DV-2026-9999'])).toBe('DV-2026-10000');
  });
});
