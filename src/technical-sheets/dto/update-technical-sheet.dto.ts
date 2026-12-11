import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateTechnicalSheetDto } from './create-technical-sheet.dto';

/**
 * Edição do cabeçalho da ficha. O conteúdo da revisão é editado pelas rotas
 * `PATCH /technical-sheets/:id/revisions/:revisionId` (Task 5).
 */
export class UpdateTechnicalSheetDto extends PartialType(
  OmitType(CreateTechnicalSheetDto, ['revision'] as const),
) {}
