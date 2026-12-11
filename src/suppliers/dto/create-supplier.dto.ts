import { IsString, MinLength, IsOptional, IsBoolean } from 'class-validator';

export class CreateSupplierDto {
  @IsString() @MinLength(1) name: string;
  @IsString() @MinLength(1) contactName: string;
  @IsString() @MinLength(1) address: string;
  @IsString() @MinLength(1) city: string;
  @IsString() @MinLength(1) state: string;
  @IsString() @MinLength(1) country: string;

  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() document?: string;
  @IsOptional() @IsString() zipCode?: string;
  @IsOptional() @IsString() addressNumber?: string;
  @IsOptional() @IsString() complement?: string;
  @IsOptional() @IsString() neighborhood?: string;
  @IsOptional() @IsString() notes?: string;

  @IsOptional() @IsBoolean() isActive?: boolean;
}
