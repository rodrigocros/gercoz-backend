import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { Severity } from '@prisma/client';
import { ToNumber } from '../../common/to-number.transform';

export class CreateDeviationDto {
  @IsOptional() @IsString() orderId?: string;
  @IsOptional() @IsString() ingredientId?: string;
  @IsOptional() @IsString() originStep?: string;
  @IsString({ message: 'Informe o requisito' })
  @MinLength(1, { message: 'Informe o requisito' })
  requirement: string;
  @IsEnum(Severity, { message: 'Gravidade inválida' })
  severity: Severity;
  @IsOptional() @ToNumber() @IsNumber({}, { message: 'Quantidade impactada inválida' })
  impactedQuantity?: number;
  @IsOptional() @IsString() impactedUnit?: string;
  @IsString({ message: 'Informe a descrição' })
  @MinLength(1, { message: 'Informe a descrição' })
  description: string;
  @IsString({ message: 'Informe o responsável' })
  @MinLength(1, { message: 'Informe o responsável' })
  responsible: string;
  @IsDateString({}, { message: 'Informe o prazo' })
  dueAt: string;
}
