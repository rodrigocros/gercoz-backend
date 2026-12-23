import { IsNumber, IsString, Min, MinLength } from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

export class StockAdjustmentDto {
  @ToNumber()
  @IsNumber({}, { message: 'Saldo contado deve ser um número' })
  @Min(0, { message: 'Saldo contado não pode ser negativo' })
  quantity: number;

  @IsString({ message: 'Informe o motivo do ajuste' })
  @MinLength(1, { message: 'Informe o motivo do ajuste' })
  reason: string;
}

export class StockLossDto {
  @ToNumber()
  @IsNumber({}, { message: 'Quantidade deve ser um número' })
  @Min(0.0001, { message: 'Quantidade deve ser maior que zero' })
  quantity: number;

  @IsString({ message: 'Informe o motivo da perda' })
  @MinLength(1, { message: 'Informe o motivo da perda' })
  reason: string;
}
