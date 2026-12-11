import { Transform } from 'class-transformer';

/**
 * Converte strings numéricas (inclusive com vírgula decimal) em number antes da
 * validação. Campos em branco viram `undefined` para que `@IsOptional` os trate
 * como ausentes; valores não numéricos passam inalterados para o `@IsNumber`
 * rejeitar.
 */
export function ToNumber(): PropertyDecorator {
  return Transform(({ value }: { value?: unknown }) => {
    if (typeof value === 'number') return value;
    if (typeof value !== 'string') return value;

    const trimmed = value.trim();
    if (trimmed === '') return undefined;

    const parsed = Number(trimmed.replace(',', '.'));
    return Number.isNaN(parsed) ? value : parsed;
  });
}
