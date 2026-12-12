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
  @IsOptional() @ToNumber() @IsNumber() @IsPositive() plannedWeight?: number;
  @IsOptional() @ToNumber() @IsInt() @IsPositive() plannedPortions?: number;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) packagingCost?: number;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) otherCosts?: number;
  @IsOptional() @IsString() equipment?: string;
  @IsOptional() @IsString() program?: string;
  @IsOptional() @IsString() gn?: string;
  @IsOptional() @ToNumber() @IsInt() @IsPositive() batches?: number;
  @IsOptional() @IsString() shift?: string;
  @IsOptional() @IsString() team?: string;
  @IsOptional() @IsDateString() startAt?: string;
  @IsOptional() @IsString() notes?: string;
}
