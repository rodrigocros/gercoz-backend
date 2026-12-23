import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
} from 'class-validator';
import { Unit } from '@prisma/client';
import { ToNumber } from '../../common/to-number.transform';

export class UpdateConsumptionDto {
  @IsOptional()
  @ToNumber()
  @IsNumber({}, { message: 'Quantidade deve ser um número' })
  @IsPositive({ message: 'Quantidade deve ser maior que zero' })
  quantity?: number;
  @IsOptional() @IsEnum(Unit, { message: 'Unidade inválida' }) unit?: Unit;
  @IsOptional()
  @IsString({ message: 'Lote de origem deve ser um texto' })
  sourceLot?: string;
  @IsOptional()
  @IsString({ message: 'Observações deve ser um texto' })
  notes?: string;
}
