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
  @IsString({ message: 'Categoria é obrigatória' })
  @MinLength(1, { message: 'Categoria é obrigatória' })
  category: string;
  @IsString({ message: 'Alimento é obrigatório' })
  @MinLength(1, { message: 'Alimento é obrigatório' })
  food: string;
  @IsOptional() @IsString() descricaoOriginal?: string;
  @IsString({ message: 'Método é obrigatório' })
  @MinLength(1, { message: 'Método é obrigatório' })
  method: string;
  @IsOptional() @IsString() metodoOriginal?: string;
  @IsOptional() @IsString() presentation?: string;
  @IsString({ message: 'Tipo de fator é obrigatório' })
  @MinLength(1, { message: 'Tipo de fator é obrigatório' })
  factorType: string;

  /** Sem teto: FCo > 1 é válido. */
  @ToNumber()
  @IsNumber({}, { message: 'Fator deve ser um número' })
  @IsPositive({ message: 'Fator deve ser maior que zero' })
  fator: number;

  @IsOptional() @ToNumber() @IsNumber() @Min(0) rendimentoPercentual?: number;
  @IsOptional() @ToNumber() @IsNumber() @IsPositive() fatorComResiduos?: number;
  @IsOptional() @ToNumber() @IsInt() @Min(1) sampleSize?: number;
  @IsOptional() @IsString() incerteza?: string;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) minFactor?: number;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) maxFactor?: number;
  @IsOptional() @IsString() tempCentroEstudoC?: string;
  @IsString({ message: 'Base denominador é obrigatória' })
  @MinLength(1, { message: 'Base denominador é obrigatória' })
  baseDenominador: string;
  @IsString({ message: 'Base numerador é obrigatória' })
  @MinLength(1, { message: 'Base numerador é obrigatória' })
  baseNumerador: string;
  @IsString({ message: 'Fonte é obrigatória' })
  @MinLength(1, { message: 'Fonte é obrigatória' })
  fonte: string;
  @IsOptional() @IsString() url?: string;
  @IsOptional() @IsString() localizador?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() observacao?: string;
}
