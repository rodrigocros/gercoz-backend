import { IsString, IsNumber, IsOptional, IsDateString, Min } from 'class-validator';

export class CreatePurchaseDto {
  @IsString() supplierId: string;
  @IsNumber() @Min(0.001) quantity: number;
  @IsNumber() @Min(0.01) totalValue: number;
  @IsOptional() @IsDateString() purchasedAt?: string;
  @IsOptional() @IsString() notes?: string;
}
