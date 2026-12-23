import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MinLength,
} from 'class-validator';
import { Unit } from '@prisma/client';
import { ToNumber } from '../../common/to-number.transform';

export class CreateConsumptionDto {
  @IsString({ message: 'Selecione um insumo' })
  @MinLength(1, { message: 'Selecione um insumo' })
  ingredientId: string;
  @ToNumber()
  @IsNumber({}, { message: 'Quantidade deve ser um número' })
  @IsPositive({ message: 'Quantidade deve ser maior que zero' })
  quantity: number;
  @IsEnum(Unit, { message: 'Unidade inválida' }) unit: Unit;
  @IsOptional()
  @IsString({ message: 'Lote de origem deve ser um texto' })
  sourceLot?: string;
  @IsOptional()
  @IsString({ message: 'Observações deve ser um texto' })
  notes?: string;
}
