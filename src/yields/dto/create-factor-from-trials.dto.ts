import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { FactorKind } from '@prisma/client';

/**
 * Fator medido a partir dos ensaios AF-R07. O status e o valor nunca vêm do
 * cliente: nasce `MEASURED`, com valor agregado dos ensaios, e só é homologado
 * pela ação humana de aprovação.
 */
export class CreateFactorFromTrialsDto {
  @IsEnum(FactorKind) kind: FactorKind;

  @IsString() @MinLength(1) ingredientId: string;

  @IsOptional() @IsString() cut?: string;
  @IsOptional() @IsString() method?: string;
  @IsOptional() @IsString() equipment?: string;
  @IsOptional() @IsString() weighingPoint?: string;

  @IsOptional() @IsDateString() performedFrom?: string;
  @IsOptional() @IsDateString() performedTo?: string;

  @IsOptional() @IsString() source?: string;
  @IsOptional() @IsString() sourceRef?: string;

  @IsOptional() @IsDateString() validFrom?: string;
  @IsOptional() @IsDateString() validTo?: string;

  @IsOptional() @IsString() notes?: string;
}
