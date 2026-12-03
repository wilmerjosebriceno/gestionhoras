import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

const TIPOS_CAMBIO = ['nuevo', 'mejora', 'bugfix'];
const ESTADOS_CAMBIO = [
  'borrador',
  'en_desarrollo',
  'en_pruebas',
  'validado_tester',
  'validado_gerencia',
  'documentado',
  'publicado',
  'cerrado',
  'rechazado',
];
const PRIORIDADES = ['baja', 'media', 'alta'];
const ESTADOS_VERSION = ['planificada', 'en_desarrollo', 'en_pruebas', 'publicada'];
const ACCIONES = [
  'iniciar_desarrollo',
  'enviar_pruebas',
  'aprobar_tester',
  'rechazar_tester',
  'aprobar_gerencia',
  'rechazar_gerencia',
  'documentar',
  'publicar',
  'cerrar',
  'reabrir',
];

/* ==================== Consultas ==================== */

export class QueryCambioDto {
  @IsOptional() @IsString() @MaxLength(120) search?: string;
  @IsOptional() @IsIn(ESTADOS_CAMBIO) estado?: string;
  @IsOptional() @IsIn(TIPOS_CAMBIO) tipo?: string;
  @IsOptional() @Type(() => Number) @IsInt() idModulo?: number;
  @IsOptional() @Type(() => Number) @IsInt() idVersion?: number;
  @IsOptional() @Type(() => Number) @IsInt() page?: number;
  @IsOptional() @Type(() => Number) @IsInt() limit?: number;
}

export class QueryVersionDto {
  @IsOptional() @IsIn(ESTADOS_VERSION) estado?: string;
}

export class QueryDocumentacionDto {
  @IsOptional() @IsString() @MaxLength(120) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() idModulo?: number;
  @IsOptional() @IsIn(TIPOS_CAMBIO) tipo?: string;
  @IsOptional() @Type(() => Number) @IsInt() idVersion?: number;
  @IsOptional() @Type(() => Number) @IsInt() page?: number;
  @IsOptional() @Type(() => Number) @IsInt() limit?: number;
}

/* ==================== Cambios ==================== */

export class CrearCambioDto {
  @IsOptional() @Type(() => Number) @IsInt() idVersion?: number;
  @IsOptional() @Type(() => Number) @IsInt() idModulo?: number;
  @IsOptional() @Type(() => Number) @IsInt() idProceso?: number;
  @IsOptional() @IsIn(TIPOS_CAMBIO) tipo?: string;
  @IsString() @MaxLength(250) titulo: string;
  @IsOptional() @IsString() @MaxLength(10000) descripcion?: string;
  @IsOptional() @IsString() @MaxLength(10000) objetivo?: string;
  @IsOptional() @IsString() @MaxLength(10000) condicionesPrevias?: string;
  @IsOptional() @IsString() @MaxLength(10000) condicionesPosteriores?: string;
  @IsOptional() @IsIn(PRIORIDADES) prioridad?: string;
  @IsOptional() @Type(() => Number) @IsInt() idDesarrollador?: number;
  @IsOptional() @IsString() @MaxLength(30) casoMantis?: string;
}

export class ActualizarCambioDto {
  @IsOptional() @Type(() => Number) @IsInt() idVersion?: number;
  @IsOptional() @Type(() => Number) @IsInt() idModulo?: number;
  @IsOptional() @Type(() => Number) @IsInt() idProceso?: number;
  @IsOptional() @IsIn(TIPOS_CAMBIO) tipo?: string;
  @IsOptional() @IsString() @MaxLength(250) titulo?: string;
  @IsOptional() @IsString() @MaxLength(10000) descripcion?: string;
  @IsOptional() @IsString() @MaxLength(10000) objetivo?: string;
  @IsOptional() @IsString() @MaxLength(10000) condicionesPrevias?: string;
  @IsOptional() @IsString() @MaxLength(10000) condicionesPosteriores?: string;
  @IsOptional() @IsIn(PRIORIDADES) prioridad?: string;
  @IsOptional() @Type(() => Number) @IsInt() idDesarrollador?: number;
  @IsOptional() @IsString() @MaxLength(30) casoMantis?: string;
  @IsOptional() @IsIn(ESTADOS_CAMBIO) estado?: string;
}

export class TransicionDto {
  @IsIn(ACCIONES) accion: string;
  @IsOptional() @IsString() @MaxLength(5000) comentario?: string;
}

/* ==================== Documentación ==================== */

export class GuardarDocumentacionDto {
  @IsOptional() @IsString() @MaxLength(250) titulo?: string;
  @IsOptional() @IsString() @MaxLength(50000) contenido?: string;
  @IsOptional() @IsBoolean() publicar?: boolean;
}

/* ==================== Versiones ==================== */

export class CrearVersionDto {
  @IsString() @MaxLength(20) numero: string;
  @IsOptional() @IsString() @MaxLength(200) nombre?: string;
  @IsOptional() @IsString() @MaxLength(10000) descripcion?: string;
  @IsOptional() @IsString() fechaPlanificada?: string;
  @IsOptional() @IsIn(ESTADOS_VERSION) estado?: string;
}

export class ActualizarVersionDto {
  @IsOptional() @IsString() @MaxLength(20) numero?: string;
  @IsOptional() @IsString() @MaxLength(200) nombre?: string;
  @IsOptional() @IsString() @MaxLength(10000) descripcion?: string;
  @IsOptional() @IsString() fechaPlanificada?: string;
  @IsOptional() @IsString() fechaPublicacion?: string;
  @IsOptional() @IsIn(ESTADOS_VERSION) estado?: string;
}

/* ==================== Catálogos ==================== */

export class CrearModuloDto {
  @IsString() @MaxLength(30) codigo: string;
  @IsString() @MaxLength(150) nombre: string;
  @IsOptional() @IsString() @MaxLength(5000) descripcion?: string;
}

export class ActualizarModuloDto {
  @IsOptional() @IsString() @MaxLength(30) codigo?: string;
  @IsOptional() @IsString() @MaxLength(150) nombre?: string;
  @IsOptional() @IsString() @MaxLength(5000) descripcion?: string;
  @IsOptional() @IsBoolean() activo?: boolean;
}

export class CrearProcesoDto {
  @Type(() => Number) @IsInt() idModulo: number;
  @IsString() @MaxLength(30) codigo: string;
  @IsString() @MaxLength(200) nombre: string;
  @IsOptional() @IsString() @MaxLength(5000) descripcion?: string;
}

export class ActualizarProcesoDto {
  @IsOptional() @Type(() => Number) @IsInt() idModulo?: number;
  @IsOptional() @IsString() @MaxLength(30) codigo?: string;
  @IsOptional() @IsString() @MaxLength(200) nombre?: string;
  @IsOptional() @IsString() @MaxLength(5000) descripcion?: string;
  @IsOptional() @IsBoolean() activo?: boolean;
}

export class CrearPersonaDto {
  @IsString() @MaxLength(150) nombre: string;
  @IsOptional() @IsString() @MaxLength(150) correo?: string;
  @IsOptional() @IsString() @MaxLength(100) cargo?: string;
  @IsOptional() @IsString() @MaxLength(36) idUsuario?: string;
  @IsOptional() @IsArray() @Type(() => Number) @IsInt({ each: true }) roles?: number[];
}

export class ActualizarPersonaDto {
  @IsOptional() @IsString() @MaxLength(150) nombre?: string;
  @IsOptional() @IsString() @MaxLength(150) correo?: string;
  @IsOptional() @IsString() @MaxLength(100) cargo?: string;
  @IsOptional() @IsString() @MaxLength(36) idUsuario?: string;
  @IsOptional() @IsArray() @Type(() => Number) @IsInt({ each: true }) roles?: number[];
  @IsOptional() @IsBoolean() activo?: boolean;
}

export class CrearRolDto {
  @IsString() @MaxLength(40) codigo: string;
  @IsString() @MaxLength(100) nombre: string;
}
