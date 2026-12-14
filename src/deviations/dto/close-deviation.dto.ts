import { IsInt, IsOptional, IsString, Min } from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

export class CloseDeviationDto {
  @ToNumber() @IsInt() @Min(1) version: number;
  @IsOptional() @IsString() disposition?: string;
  @IsOptional() @IsString() notes?: string;
}
