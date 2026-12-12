import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { FactorKind } from '@prisma/client';
import { ToNumber } from '../../common/to-number.transform';

/**
 * Fator de rendimento. O status nunca é aceito na criação: todo fator nasce
 * `REFERENCE` e só passa a `APPROVED` pela homologação humana.
 */
export class CreateYieldFactorDto {
  @IsOptional() @IsString() @MinLength(1) ingredientId?: string;

  @IsEnum(FactorKind) kind: FactorKind;

  @IsOptional() @IsString() cut?: string;
  @IsOptional() @IsString() method?: string;
  @IsOptional() @IsString() equipment?: string;
  @IsOptional() @IsString() weighingPoint?: string;

  /** Sem teto: FCo > 1 é válido. */
  @ToNumber() @IsNumber() @IsPositive() value: number;

  @IsOptional() @IsString() source?: string;
  @IsOptional() @IsString() sourceRef?: string;

  @IsOptional() @ToNumber() @IsInt() @Min(1) sampleSize?: number;

  @IsOptional() @IsDateString() validFrom?: string;
  @IsOptional() @IsDateString() validTo?: string;

  @IsOptional() @IsString() notes?: string;
}
