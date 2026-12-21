import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  LeftoverPolicy,
  MeasurementBase,
  SheetItemKind,
  Unit,
  YieldMode,
  YieldRole,
} from '@prisma/client';
import { ToNumber } from '../../common/to-number.transform';

export class SheetItemDto {
  @IsEnum(SheetItemKind) kind: SheetItemKind;
  @IsOptional() @IsString() ingredientId?: string;
  @IsOptional() @IsString() subrecipeRevisionId?: string;
  @IsEnum(MeasurementBase) base: MeasurementBase;
  @IsOptional() @IsEnum(YieldRole) yieldRole?: YieldRole;
  @ToNumber() @IsNumber() @IsPositive() quantity: number;
  @IsEnum(Unit) unit: Unit;
  @IsOptional() @ToNumber() @IsNumber() @IsPositive() fc?: number;
  @IsOptional() @ToNumber() @IsNumber() @IsPositive() fco?: number;
  @IsOptional() @IsString() factorId?: string;
  @IsOptional() @IsString() fcoFactorId?: string;
  @IsOptional() @IsString() notes?: string;
}

export class SheetStepDto {
  @IsOptional() @ToNumber() @IsInt() @Min(0) sortOrder?: number;
  @IsString() @IsNotEmpty() procedure: string;
  @IsOptional() @IsString() parameter?: string;
  @IsOptional() @IsString() controlPoint?: string;
  @IsOptional() @IsString() criterion?: string;
  @IsOptional() @IsString() responsible?: string;
  @IsOptional() @IsString() equipment?: string;
  @IsOptional() @IsString() notes?: string;
}

export class SheetAllergenDto {
  @IsString() @IsNotEmpty() name: string;
  @IsOptional() @IsString() sourceItemId?: string;
  @IsOptional() @IsBoolean() crossContaminationRisk?: boolean;
  @IsOptional() @IsString() notes?: string;
}

export class RevisionContentDto {
  @IsOptional() @ToNumber() @IsNumber() @Min(0) yieldWeight?: number;
  @IsOptional() @IsEnum(Unit) yieldUnit?: Unit;
  @IsOptional() @IsEnum(YieldMode) yieldMode?: YieldMode;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) standardPortion?: number;
  @IsOptional() @IsEnum(Unit) portionUnit?: Unit;
  @IsOptional() @ToNumber() @IsInt() @Min(0) plannedPortions?: number;
  @IsOptional() @IsEnum(LeftoverPolicy) leftoverPolicy?: LeftoverPolicy;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) packagingCost?: number;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) otherCosts?: number;
  @IsOptional() @IsString() changeReason?: string;
  @IsOptional() @IsString() notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SheetItemDto)
  items?: SheetItemDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SheetStepDto)
  steps?: SheetStepDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SheetAllergenDto)
  allergens?: SheetAllergenDto[];
}
