import { IsInt, Min } from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';
import { ProductionPlanningDto } from './production-planning.dto';

export class UpdateProductionOrderDto extends ProductionPlanningDto {
  @ToNumber() @IsInt() @Min(1) version: number;
}
