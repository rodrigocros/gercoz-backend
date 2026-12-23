import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

export class CreatePurchaseInvoiceItemDto {
  @IsString({ message: 'Selecione um insumo' })
  ingredientId: string;

  @ToNumber()
  @IsNumber({}, { message: 'Quantidade deve ser um número' })
  @Min(0.0001, { message: 'Quantidade deve ser maior que zero' })
  quantity: number;

  @ToNumber()
  @IsNumber({}, { message: 'Valor unitário deve ser um número' })
  @Min(0.0001, { message: 'Valor unitário deve ser maior que zero' })
  unitPrice: number;

  @IsOptional()
  @IsString()
  lot?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Validade inválida' })
  expiryDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreatePurchaseInvoiceDto {
  @IsString({ message: 'Selecione um fornecedor' })
  supplierId: string;

  @IsOptional()
  @IsString()
  invoiceNumber?: string;

  @IsOptional()
  @IsString()
  accessKey?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Data da compra inválida' })
  purchasedAt?: string;

  @IsOptional()
  @ToNumber()
  @IsNumber({}, { message: 'Frete deve ser um número' })
  @Min(0, { message: 'Frete não pode ser negativo' })
  freight?: number;

  @IsOptional()
  @ToNumber()
  @IsNumber({}, { message: 'Desconto deve ser um número' })
  @Min(0, { message: 'Desconto não pode ser negativo' })
  discount?: number;

  @IsOptional()
  @ToNumber()
  @IsNumber({}, { message: 'Impostos devem ser um número' })
  @Min(0, { message: 'Impostos não podem ser negativos' })
  taxes?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsArray({ message: 'Informe ao menos um item na nota' })
  @ArrayMinSize(1, { message: 'Informe ao menos um item na nota' })
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseInvoiceItemDto)
  items: CreatePurchaseInvoiceItemDto[];
}
