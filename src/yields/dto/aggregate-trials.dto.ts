import { IsDateString, IsOptional, IsString, MinLength } from 'class-validator';

/**
 * Critérios do agregado AF-R07: seleciona os ensaios comparáveis de um insumo.
 * As massas nunca vêm do cliente — só do que já foi registrado em ensaios.
 */
export class AggregateTrialsDto {
  @IsString() @MinLength(1) ingredientId: string;

  @IsOptional() @IsString() method?: string;
  @IsOptional() @IsString() equipment?: string;
  @IsOptional() @IsString() weighingPoint?: string;

  @IsOptional() @IsDateString() performedFrom?: string;
  @IsOptional() @IsDateString() performedTo?: string;
}
