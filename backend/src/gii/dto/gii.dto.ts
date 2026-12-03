import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Codigos del grafo: MOD-*, CLA-*, EVT-*, PROC-* y GS-* (gestionsigesp). */
const CODIGO = /^(?:(?:MOD|CLA|EVT|PROC)-[A-Z0-9_-]+|GS-[A-Z0-9_-]+)$/;

/** Filtro comun por objetivo analizado (SIGESP-ERP-V3, GESTIONSIGESP...). */
export class QueryObjetivoDto {
  @IsOptional()
  @IsString()
  objetivo?: string;
}

/** Consulta de modulos con su volumen de procesos y eventos. */
export class QueryModulosDto extends QueryObjetivoDto {
  @IsOptional()
  @IsString()
  texto?: string;
}

/** Procesos documentados de un modulo. */
export class QueryProcesosDto {
  @IsString()
  @Matches(CODIGO, { message: 'modulo invalido' })
  modulo: string;

  @IsOptional()
  @IsString()
  objetivo?: string;
}

/** Eventos de un proceso o de una clase. */
export class QueryEventosDto {
  @IsOptional()
  @Matches(CODIGO, { message: 'proceso invalido' })
  proceso?: string;

  @IsOptional()
  @Matches(CODIGO, { message: 'clase invalida' })
  clase?: string;
}

/** Generacion del checklist de impacto. */
export class ChecklistDto {
  @IsOptional()
  @Matches(CODIGO, { message: 'evento invalido' })
  evento?: string;

  @IsOptional()
  @Matches(CODIGO, { message: 'proceso invalido' })
  proceso?: string;

  @IsOptional()
  @Matches(CODIGO, { message: 'clase invalida' })
  clase?: string;

  @IsOptional()
  @Matches(CODIGO, { message: 'modulo invalido' })
  modulo?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3)
  profundidad?: number;
}

/** Relaciones de un evento, proceso o clase. */
export class QueryRelacionesDto {
  @IsOptional()
  @Matches(CODIGO, { message: 'evento invalido' })
  evento?: string;

  @IsOptional()
  @Matches(CODIGO, { message: 'proceso invalido' })
  proceso?: string;

  @IsOptional()
  @Matches(CODIGO, { message: 'clase invalida' })
  clase?: string;
}

/** Escenarios de regresion de un modulo. */
export class QueryEscenariosDto {
  @IsString()
  @Matches(CODIGO, { message: 'modulo invalido' })
  modulo: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limite?: number;
}

/** Listado de tickets de Soporte con su avance. */
export class QueryIncidenciasDto {
  @IsOptional()
  @IsString()
  texto?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limite?: number;
}

/** Cambio de estado de un impacto del checklist. */
export class ActualizarImpactoDto {
  @IsIn(['pendiente', 'probado', 'descartado', 'no_aplica'])
  estado: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  justificacion?: string;
}
