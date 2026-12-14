import { IsEnum, IsOptional, IsString } from 'class-validator';
import { DeviationStatus, Severity } from '@prisma/client';

export class ListDeviationsQuery {
  @IsOptional() @IsEnum(DeviationStatus, { message: 'Estado inválido' })
  status?: DeviationStatus;
  @IsOptional() @IsEnum(Severity, { message: 'Gravidade inválida' })
  severity?: Severity;
  @IsOptional() @IsString() orderId?: string;
}
