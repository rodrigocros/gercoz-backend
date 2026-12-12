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
  @IsOptional() @ToNumber() @IsNumber() @IsPositive() quantity?: number;
  @IsOptional() @IsEnum(Unit) unit?: Unit;
  @IsOptional() @IsString() sourceLot?: string;
  @IsOptional() @IsString() notes?: string;
}
