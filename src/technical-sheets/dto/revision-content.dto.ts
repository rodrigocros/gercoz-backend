import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  LeftoverPolicy,
  MeasurementBase,
  SheetItemKind,
  Unit,
  YieldMode,
  YieldRole,
} from '@prisma/client';
import { ToNumber } from '../../common/to-number.transform';

export class SheetItemDto {
  @IsEnum(SheetItemKind, { message: 'Tipo de item inválido' })
  kind: SheetItemKind;
  @IsOptional() @IsString({ message: 'Insumo inválido' }) ingredientId?: string;
  @IsOptional()
  @IsString({ message: 'Sub-receita inválida' })
  subrecipeRevisionId?: string;
  @IsEnum(MeasurementBase, { message: 'Base de medição inválida' })
  base: MeasurementBase;
  @IsOptional()
  @IsEnum(YieldRole, { message: 'Papel no rendimento inválido' })
  yieldRole?: YieldRole;
  @ToNumber()
  @IsNumber({}, { message: 'Quantidade deve ser um número' })
  @IsPositive({ message: 'Quantidade deve ser maior que zero' })
  quantity: number;
  @IsEnum(Unit, { message: 'Unidade inválida' }) unit: Unit;
  @IsOptional()
  @ToNumber()
  @IsNumber({}, { message: 'FC deve ser um número' })
  @IsPositive({ message: 'FC deve ser maior que zero' })
  fc?: number;
  @IsOptional()
  @ToNumber()
  @IsNumber({}, { message: 'FCO deve ser um número' })
  @IsPositive({ message: 'FCO deve ser maior que zero' })
  fco?: number;
  @IsOptional() @IsString({ message: 'Fator inválido' }) factorId?: string;
  @IsOptional()
  @IsString({ message: 'Fator FCO inválido' })
  fcoFactorId?: string;
  @IsOptional()
  @IsString({ message: 'Observações deve ser um texto' })
  notes?: string;
}

export class SheetStepDto {
  @IsOptional()
  @ToNumber()
  @IsInt({ message: 'Ordem deve ser um número inteiro' })
  @Min(0, { message: 'Ordem não pode ser negativa' })
  sortOrder?: number;
  @IsString({ message: 'Procedimento é obrigatório' })
  @IsNotEmpty({ message: 'Procedimento é obrigatório' })
  procedure: string;
  @IsOptional()
  @IsString({ message: 'Parâmetro deve ser um texto' })
  parameter?: string;
  @IsOptional()
  @IsString({ message: 'Ponto de controle deve ser um texto' })
  controlPoint?: string;
  @IsOptional()
  @IsString({ message: 'Critério deve ser um texto' })
  criterion?: string;
  @IsOptional()
  @IsString({ message: 'Responsável deve ser um texto' })
  responsible?: string;
  @IsOptional()
  @IsString({ message: 'Equipamento deve ser um texto' })
  equipment?: string;
  @IsOptional()
  @IsString({ message: 'Observações deve ser um texto' })
  notes?: string;
}

export class SheetAllergenDto {
  @IsString({ message: 'Nome do alergênico é obrigatório' })
  @IsNotEmpty({ message: 'Nome do alergênico é obrigatório' })
  name: string;
  @IsOptional()
  @IsString({ message: 'Item de origem inválido' })
  sourceItemId?: string;
  @IsOptional()
  @IsBoolean({ message: 'Risco de contaminação deve ser verdadeiro ou falso' })
  crossContaminationRisk?: boolean;
  @IsOptional()
  @IsString({ message: 'Observações deve ser um texto' })
  notes?: string;
}

export class RevisionContentDto {
  @IsOptional()
  @ToNumber()
  @IsNumber({}, { message: 'Rendimento deve ser um número' })
  @Min(0, { message: 'Rendimento não pode ser negativo' })
  yieldWeight?: number;
  @IsOptional()
  @IsEnum(Unit, { message: 'Unidade de rendimento inválida' })
  yieldUnit?: Unit;
  @IsOptional()
  @IsEnum(YieldMode, { message: 'Modo de rendimento inválido' })
  yieldMode?: YieldMode;
  @IsOptional()
  @ToNumber()
  @IsNumber({}, { message: 'Porção padrão deve ser um número' })
  @Min(0, { message: 'Porção padrão não pode ser negativa' })
  standardPortion?: number;
  @IsOptional()
  @IsEnum(Unit, { message: 'Unidade da porção inválida' })
  portionUnit?: Unit;
  @IsOptional()
  @ToNumber()
  @IsInt({ message: 'Porções planejadas deve ser um número inteiro' })
  @Min(0, { message: 'Porções planejadas não pode ser negativo' })
  plannedPortions?: number;
  @IsOptional()
  @IsEnum(LeftoverPolicy, { message: 'Política de sobras inválida' })
  leftoverPolicy?: LeftoverPolicy;
  @IsOptional()
  @ToNumber()
  @IsNumber({}, { message: 'Custo de embalagem deve ser um número' })
  @Min(0, { message: 'Custo de embalagem não pode ser negativo' })
  packagingCost?: number;
  @IsOptional()
  @ToNumber()
  @IsNumber({}, { message: 'Outros custos deve ser um número' })
  @Min(0, { message: 'Outros custos não pode ser negativo' })
  otherCosts?: number;
  @IsOptional()
  @IsString({ message: 'Motivo da alteração deve ser um texto' })
  changeReason?: string;
  @IsOptional()
  @IsString({ message: 'Observações deve ser um texto' })
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SheetItemDto)
  items?: SheetItemDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SheetStepDto)
  steps?: SheetStepDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SheetAllergenDto)
  allergens?: SheetAllergenDto[];
}
