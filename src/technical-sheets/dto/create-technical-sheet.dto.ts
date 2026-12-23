import {
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { RevisionContentDto } from './revision-content.dto';

export class CreateTechnicalSheetDto {
  @IsString({ message: 'Código é obrigatório' })
  @IsNotEmpty({ message: 'Código é obrigatório' })
  code: string;
  @IsString({ message: 'Nome é obrigatório' })
  @IsNotEmpty({ message: 'Nome é obrigatório' })
  name: string;
  @IsOptional()
  @IsString({ message: 'Nome comercial deve ser um texto' })
  commercialName?: string;
  @IsOptional()
  @IsString({ message: 'Categoria deve ser um texto' })
  category?: string;
  @IsOptional()
  @IsString({ message: 'Setor deve ser um texto' })
  sector?: string;
  @IsOptional() @IsString({ message: 'Produto inválido' }) productId?: string;
  @ValidateNested()
  @Type(() => RevisionContentDto)
  revision: RevisionContentDto;
}
