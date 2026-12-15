import {
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

/**
 * Cadastro manual de um fator no catálogo. Dimensões normalizadas são
 * informadas por nome e reaproveitadas (ou criadas) pelo serviço.
 */
export class CreateYieldCatalogFactorDto {
  @IsString() @MinLength(1) category: string;
  @IsString() @MinLength(1) food: string;
  @IsOptional() @IsString() descricaoOriginal?: string;
  @IsString() @MinLength(1) method: string;
  @IsOptional() @IsString() metodoOriginal?: string;
  @IsOptional() @IsString() presentation?: string;
  @IsString() @MinLength(1) factorType: string;

  /** Sem teto: FCo > 1 é válido. */
  @ToNumber() @IsNumber() @IsPositive() fator: number;

  @IsOptional() @ToNumber() @IsNumber() @Min(0) rendimentoPercentual?: number;
  @IsOptional() @ToNumber() @IsNumber() @IsPositive() fatorComResiduos?: number;
  @IsOptional() @ToNumber() @IsInt() @Min(1) sampleSize?: number;
  @IsOptional() @IsString() incerteza?: string;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) minFactor?: number;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) maxFactor?: number;
  @IsOptional() @IsString() tempCentroEstudoC?: string;
  @IsString() @MinLength(1) baseDenominador: string;
  @IsString() @MinLength(1) baseNumerador: string;
  @IsString() @MinLength(1) fonte: string;
  @IsOptional() @IsString() url?: string;
  @IsOptional() @IsString() localizador?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() observacao?: string;
}
