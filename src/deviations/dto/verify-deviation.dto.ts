import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

export class VerifyDeviationDto {
  @ToNumber() @IsInt() @Min(1) version: number;
  @IsString({ message: 'Informe o método de verificação' })
  @MinLength(1, { message: 'Informe o método de verificação' })
  verificationMethod: string;
  @IsString({ message: 'Informe o resultado da verificação' })
  @MinLength(1, { message: 'Informe o resultado da verificação' })
  verificationResult: string;
  @IsString({ message: 'Informe a evidência' })
  @MinLength(1, { message: 'Informe a evidência' })
  evidence: string;
  @IsBoolean({ message: 'Informe se a eficácia foi comprovada' })
  verificationPassed: boolean;
  @IsOptional() @IsString() notes?: string;
}
