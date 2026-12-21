/**
 * Formatação numérica pt-BR para CSV: vírgula decimal, sem separador de
 * milhar (para não confundir parsers) e sem ruído de ponto flutuante.
 */
export function formatBrNumber(
  value: number | null | undefined,
  decimals = 6,
  fixed = false,
): string {
  if (value === null || value === undefined) return '';
  if (!Number.isFinite(value)) return '';

  const rounded = Number(value.toFixed(decimals));
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  const text = fixed
    ? normalized.toFixed(decimals)
    : String(Number(normalized.toFixed(decimals)));

  return text.replace('.', ',');
}

export function formatBrMoney(value: number | null | undefined): string {
  return formatBrNumber(value, 2, true);
}

export function formatBrQuantity(value: number | null | undefined): string {
  return formatBrNumber(value, 6, false);
}

export function formatBrFactor(value: number | null | undefined): string {
  return formatBrNumber(value, 6, false);
}

export function formatBrPercent(value: number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return `${formatBrNumber(value * 100, 1, true)}%`;
}
