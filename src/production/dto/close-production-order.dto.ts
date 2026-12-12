import {
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
} from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

export class CloseProductionOrderDto {
  @IsOptional() @ToNumber() @IsNumber() @IsPositive() actualWeight?: number;
  @IsOptional() @ToNumber() @IsInt() @Min(0) actualPortions?: number;
  @IsOptional() @ToNumber() @IsInt() @Min(0) rejectedPortions?: number;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) leftoverWeight?: number;
  @IsOptional() @IsString() leftoverDestination?: string;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) packagingCost?: number;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) otherCosts?: number;
  @IsOptional() @IsString() notes?: string;
}
