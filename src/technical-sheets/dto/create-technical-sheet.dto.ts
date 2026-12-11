import {
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { RevisionContentDto } from './revision-content.dto';

export class CreateTechnicalSheetDto {
  @IsString() @IsNotEmpty() code: string;
  @IsString() @IsNotEmpty() name: string;
  @IsOptional() @IsString() commercialName?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsString() sector?: string;
  @IsOptional() @IsString() productId?: string;
  @ValidateNested()
  @Type(() => RevisionContentDto)
  revision: RevisionContentDto;
}
