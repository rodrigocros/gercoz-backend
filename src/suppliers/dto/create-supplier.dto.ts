import { IsString, MinLength, IsOptional, IsBoolean } from 'class-validator';

export class CreateSupplierDto {
  @IsString({ message: 'Nome é obrigatório' })
  @MinLength(1, { message: 'Nome é obrigatório' })
  name: string;

  @IsString({ message: 'Contato é obrigatório' })
  @MinLength(1, { message: 'Contato é obrigatório' })
  contactName: string;

  @IsString({ message: 'Endereço é obrigatório' })
  @MinLength(1, { message: 'Endereço é obrigatório' })
  address: string;

  @IsString({ message: 'Cidade é obrigatória' })
  @MinLength(1, { message: 'Cidade é obrigatória' })
  city: string;

  @IsString({ message: 'Estado é obrigatório' })
  @MinLength(1, { message: 'Estado é obrigatório' })
  state: string;

  @IsString({ message: 'País é obrigatório' })
  @MinLength(1, { message: 'País é obrigatório' })
  country: string;

  @IsOptional()
  @IsString({ message: 'Telefone deve ser um texto' })
  phone?: string;
  @IsOptional()
  @IsString({ message: 'E-mail deve ser um texto' })
  email?: string;
  @IsOptional()
  @IsString({ message: 'Documento deve ser um texto' })
  document?: string;
  @IsOptional()
  @IsString({ message: 'CEP deve ser um texto' })
  zipCode?: string;
  @IsOptional()
  @IsString({ message: 'Número deve ser um texto' })
  addressNumber?: string;
  @IsOptional()
  @IsString({ message: 'Complemento deve ser um texto' })
  complement?: string;
  @IsOptional()
  @IsString({ message: 'Bairro deve ser um texto' })
  neighborhood?: string;
  @IsOptional()
  @IsString({ message: 'Observações deve ser um texto' })
  notes?: string;

  @IsOptional()
  @IsBoolean({ message: 'Situação deve ser verdadeiro ou falso' })
  isActive?: boolean;
}
