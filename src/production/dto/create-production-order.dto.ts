import { IsString, MinLength } from 'class-validator';
import { ProductionPlanningDto } from './production-planning.dto';

export class CreateProductionOrderDto extends ProductionPlanningDto {
  @IsString() @MinLength(1) code: string;
  @IsString() @MinLength(1) sheetRevisionId: string;
}
