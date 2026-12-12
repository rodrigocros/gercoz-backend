import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

/**
 * Ensaio de rendimento. O cliente envia apenas as massas medidas: FC, FCo e
 * rendimento global são sempre calculados e gravados pelo servidor.
 */
export class CreateYieldTrialDto {
  @IsOptional() @IsString() @MinLength(1) sheetRevisionId?: string;
  @IsOptional() @IsString() @MinLength(1) ingredientId?: string;
  @IsOptional() @IsString() @MinLength(1) factorId?: string;

  @IsOptional() @IsString() lotCode?: string;
  @IsDateString() performedAt: string;
  @IsOptional() @IsString() operator?: string;
  @IsOptional() @IsString() method?: string;
  @IsOptional() @IsString() equipment?: string;
  @IsOptional() @IsString() weighingPoint?: string;

  /** Massa bruta: peso antes da limpeza/perda. */
  @ToNumber() @IsNumber() @IsPositive() pb: number;
  /** Massa líquida: peso depois da limpeza/perda. */
  @ToNumber() @IsNumber() @IsPositive() pl: number;
  /** Massa cozida/final. */
  @ToNumber() @IsNumber() @IsPositive() pc: number;

  @IsOptional() @ToNumber() @IsNumber() @Min(0) trimmings?: number;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) broth?: number;

  @IsOptional() @IsString() notes?: string;
}
