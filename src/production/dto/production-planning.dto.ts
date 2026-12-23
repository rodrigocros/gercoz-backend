import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
} from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

export class ProductionPlanningDto {
  @IsOptional()
  @ToNumber()
  @IsNumber({}, { message: 'Peso planejado deve ser um número' })
  @IsPositive({ message: 'Peso planejado deve ser maior que zero' })
  plannedWeight?: number;
  @IsOptional()
  @ToNumber()
  @IsInt({ message: 'Porções planejadas deve ser um número inteiro' })
  @IsPositive({ message: 'Porções planejadas deve ser maior que zero' })
  plannedPortions?: number;
  @IsOptional()
  @ToNumber()
  @IsNumber({}, { message: 'Custo de embalagem deve ser um número' })
  @Min(0, { message: 'Custo de embalagem não pode ser negativo' })
  packagingCost?: number;
  @IsOptional()
  @ToNumber()
  @IsNumber({}, { message: 'Outros custos deve ser um número' })
  @Min(0, { message: 'Outros custos não pode ser negativo' })
  otherCosts?: number;
  @IsOptional()
  @IsString({ message: 'Equipamento deve ser um texto' })
  equipment?: string;
  @IsOptional()
  @IsString({ message: 'Programa deve ser um texto' })
  program?: string;
  @IsOptional() @IsString({ message: 'GN deve ser um texto' }) gn?: string;
  @IsOptional()
  @ToNumber()
  @IsInt({ message: 'Lotes deve ser um número inteiro' })
  @IsPositive({ message: 'Lotes deve ser maior que zero' })
  batches?: number;
  @IsOptional()
  @IsString({ message: 'Turno deve ser um texto' })
  shift?: string;
  @IsOptional()
  @IsString({ message: 'Equipe deve ser um texto' })
  team?: string;
  @IsOptional()
  @IsDateString({}, { message: 'Data de início inválida' })
  startAt?: string;
  @IsOptional()
  @IsString({ message: 'Observações deve ser um texto' })
  notes?: string;
}
