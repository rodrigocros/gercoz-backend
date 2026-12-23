import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

export const DEVIATION_MOVEMENT_TYPES = ['LOSS', 'ADJUSTMENT'] as const;
export type DeviationMovementType = (typeof DEVIATION_MOVEMENT_TYPES)[number];

export class GenerateDeviationMovementDto {
  @IsIn(DEVIATION_MOVEMENT_TYPES, {
    message: 'Tipo de movimentação inválido',
  })
  type: DeviationMovementType;

  @ToNumber()
  @IsNumber({}, { message: 'Quantidade deve ser um número' })
  @Min(0.0001, { message: 'Quantidade deve ser maior que zero' })
  quantity: number;

  @IsOptional() @IsString() notes?: string;
}
