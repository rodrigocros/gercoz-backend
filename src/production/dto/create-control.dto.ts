import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { ControlType } from '@prisma/client';
import { ToNumber } from '../../common/to-number.transform';

export class CreateControlDto {
  @IsEnum(ControlType) type: ControlType;
  @IsDateString() measuredAt: string;
  @ToNumber() @IsNumber() value: number;
  @IsString() @MinLength(1) unit: string;
  @IsOptional() @ToNumber() @IsNumber() limitMin?: number;
  @IsOptional() @ToNumber() @IsNumber() limitMax?: number;
  @IsOptional() @IsString() popRef?: string;
  @IsOptional() @IsString() operator?: string;
  @IsOptional() @IsString() action?: string;
  @IsOptional() @IsString() notes?: string;
}
