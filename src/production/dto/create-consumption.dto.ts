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
  @IsString() @MinLength(1) ingredientId: string;
  @ToNumber() @IsNumber() @IsPositive() quantity: number;
  @IsEnum(Unit) unit: Unit;
  @IsOptional() @IsString() sourceLot?: string;
  @IsOptional() @IsString() notes?: string;
}
