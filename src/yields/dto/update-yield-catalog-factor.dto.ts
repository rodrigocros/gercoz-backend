import { PartialType } from '@nestjs/mapped-types';
import { CreateYieldCatalogFactorDto } from './create-yield-catalog-factor.dto';

export class UpdateYieldCatalogFactorDto extends PartialType(
  CreateYieldCatalogFactorDto,
) {}
