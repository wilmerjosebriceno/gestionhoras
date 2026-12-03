import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const NODOS = ['modulo', 'clase', 'funcionalidad', 'artefacto', 'escenario'];
export const TIPOS_RELACION = [
  'invoca', 'depende_de', 'comparte_tabla', 'usa', 'escribe', 'lee',
  'recalcula', 'publica_evento', 'extiende', 'requiere_permiso',
];
export const FUENTES = ['doc', 'experto', 'mantis', 'codigo'];
export const CONFIANZAS = ['alta', 'media', 'baja'];

const CODIGO = /^[A-Za-z0-9_:-]+$/;

export class QueryRelacionesAdminDto {
  @IsOptional()
  @IsString()
  objetivo?: string;

  @IsOptional()
  @IsIn(TIPOS_RELACION)
  tipo_relacion?: string;

  @IsOptional()
  @IsIn(FUENTES)
  fuente?: string;

  @IsOptional()
  @IsIn(CONFIANZAS)
  confianza?: string;

  @IsOptional()
  @IsString()
  texto?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(10)
  @Max(200)
  limite?: number;
}

export class CrearRelacionDto {
  @IsIn(NODOS)
  origen_tipo: string;

  @IsString()
  @Matches(CODIGO)
  @MaxLength(120)
  origen_codigo: string;

  @IsIn(NODOS)
  destino_tipo: string;

  @IsString()
  @Matches(CODIGO)
  @MaxLength(120)
  destino_codigo: string;

  @IsIn(TIPOS_RELACION)
  tipo_relacion: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  justificacion?: string;

  @IsOptional()
  @IsIn(FUENTES)
  fuente?: string;

  @IsOptional()
  @IsIn(CONFIANZAS)
  confianza?: string;

  @IsOptional()
  @IsString()
  objetivo?: string;
}

export class ActualizarRelacionDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  justificacion?: string;

  @IsOptional()
  @IsIn(FUENTES)
  fuente?: string;

  @IsOptional()
  @IsIn(CONFIANZAS)
  confianza?: string;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

export class ImportarRelacionesDto {
  @IsString()
  @MaxLength(5_000_000)
  csv: string;
}

export class QueryMetricasDto {
  @IsOptional()
  @IsString()
  objetivo?: string;
}
