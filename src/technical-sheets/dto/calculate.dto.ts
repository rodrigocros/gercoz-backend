import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';
import { RevisionContentDto } from './revision-content.dto';

export class CalculateDto {
  @IsOptional() @IsString() revisionId?: string;
  @IsOptional()
  @ValidateNested()
  @Type(() => RevisionContentDto)
  revision?: RevisionContentDto;

  @IsOptional() @ToNumber() @IsInt() @Min(1) plannedPortions?: number;
  @IsOptional() @ToNumber() @IsNumber() @IsPositive() plannedWeight?: number;
}
