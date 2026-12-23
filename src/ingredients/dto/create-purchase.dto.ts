import {
  IsString,
  IsNumber,
  IsOptional,
  IsDateString,
  IsPositive,
} from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

export class CreatePurchaseDto {
  @IsString({ message: 'Selecione um fornecedor' })
  supplierId: string;

  @ToNumber()
  @IsNumber({}, { message: 'Quantidade deve ser um número' })
  @IsPositive({ message: 'Quantidade deve ser maior que zero' })
  quantity: number;

  @ToNumber()
  @IsNumber({}, { message: 'Valor total deve ser um número' })
  @IsPositive({ message: 'Valor total deve ser maior que zero' })
  totalValue: number;

  @IsOptional()
  @IsDateString({}, { message: 'Data da compra inválida' })
  purchasedAt?: string;
  @IsOptional() @IsString({ message: 'Lote deve ser um texto' }) lot?: string;
  @IsOptional()
  @IsDateString({}, { message: 'Data de validade inválida' })
  expiryDate?: string;
  @IsOptional()
  @IsString({ message: 'Número da nota deve ser um texto' })
  invoiceNumber?: string;
  @IsOptional()
  @IsString({ message: 'Observações deve ser um texto' })
  notes?: string;
}
