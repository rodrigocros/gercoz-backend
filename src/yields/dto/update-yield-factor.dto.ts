import { PartialType } from '@nestjs/mapped-types';
import { CreateYieldFactorDto } from './create-yield-factor.dto';

/** O status não é editável por aqui: mudanças de status têm rotas próprias. */
export class UpdateYieldFactorDto extends PartialType(CreateYieldFactorDto) {}
