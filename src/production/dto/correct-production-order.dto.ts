import {
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  Min,
} from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';
import { CloseProductionOrderDto } from './close-production-order.dto';

export class CorrectProductionOrderDto extends CloseProductionOrderDto {
  @ToNumber() @IsInt() @Min(1) version: number;
  @IsOptional() @IsString() equipment?: string;
  @IsOptional() @IsString() program?: string;
  @IsOptional() @IsString() gn?: string;
  @IsOptional() @ToNumber() @IsInt() @IsPositive() batches?: number;
  @IsOptional() @IsString() shift?: string;
  @IsOptional() @IsString() team?: string;
}
