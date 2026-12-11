import { RevisionContentDto } from './revision-content.dto';

/**
 * Criação de uma nova revisão a partir da última aprovada. O conteúdo é
 * copiado da revisão aprovada; os campos enviados aqui (por exemplo
 * `changeReason` ou ajustes pontuais) sobrepõem a cópia.
 */
export class CreateRevisionDto extends RevisionContentDto {}
