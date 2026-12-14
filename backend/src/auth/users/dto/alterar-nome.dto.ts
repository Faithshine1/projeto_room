import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

export class AlterarNomeDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString({ message: 'Informe um nome válido.' })
  @Length(2, 100, { message: 'O nome deve ter entre 2 e 100 caracteres.' })
  nome: string;
}
