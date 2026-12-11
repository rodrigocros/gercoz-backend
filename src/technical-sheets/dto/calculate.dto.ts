import { Type } from 'class-transformer';
import { IsOptional, IsString, ValidateNested } from 'class-validator';
import { RevisionContentDto } from './revision-content.dto';

export class CalculateDto {
  @IsOptional() @IsString() revisionId?: string;
  @IsOptional()
  @ValidateNested()
  @Type(() => RevisionContentDto)
  revision?: RevisionContentDto;
}
