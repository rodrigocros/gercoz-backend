import { PartialType } from '@nestjs/mapped-types';
import { RevisionContentDto } from './revision-content.dto';

/**
 * Edição do conteúdo de uma revisão em `DRAFT`. Revisões aprovadas são
 * imutáveis (`409`).
 */
export class UpdateRevisionDto extends PartialType(RevisionContentDto) {}
