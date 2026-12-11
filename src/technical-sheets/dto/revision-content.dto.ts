import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { LeftoverPolicy, Unit } from '@prisma/client';
import { ToNumber } from '../../common/to-number.transform';

export class RevisionContentDto {
  @IsOptional() @ToNumber() @IsNumber() @Min(0) yieldWeight?: number;
  @IsOptional() @IsEnum(Unit) yieldUnit?: Unit;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) standardPortion?: number;
  @IsOptional() @IsEnum(Unit) portionUnit?: Unit;
  @IsOptional() @ToNumber() @IsInt() @Min(0) plannedPortions?: number;
  @IsOptional() @IsEnum(LeftoverPolicy) leftoverPolicy?: LeftoverPolicy;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) packagingCost?: number;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) otherCosts?: number;
  @IsOptional() @IsString() changeReason?: string;
  @IsOptional() @IsString() notes?: string;
}
