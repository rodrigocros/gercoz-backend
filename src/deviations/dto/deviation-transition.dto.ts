import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

export const TRANSITION_ACTIONS = ['contain', 'treat', 'verify', 'reopen'] as const;
export type TransitionAction = (typeof TRANSITION_ACTIONS)[number];

export class DeviationTransitionDto {
  @IsIn(TRANSITION_ACTIONS, { message: 'Ação inválida' })
  action: TransitionAction;
  @ToNumber() @IsInt() @Min(1) version: number;
  @IsOptional() @IsString() containment?: string;
  @IsOptional() @IsString() cause?: string;
  @IsOptional() @IsString() correctiveAction?: string;
  @IsOptional() @IsString() disposition?: string;
  @IsOptional() @IsDateString({}, { message: 'Informe um novo prazo válido' })
  newDueAt?: string;
  @IsOptional() @IsString() notes?: string;
}
