import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import {
  PermisoOptions,
  RequierePermiso,
} from '../common/decorators/requiere-permiso.decorator';
import { GiiService } from './gii.service';
import {
  ActualizarImpactoDto,
  ChecklistDto,
  QueryEscenariosDto,
  QueryEventosDto,
  QueryIncidenciasDto,
  QueryModulosDto,
  QueryObjetivoDto,
  QueryProcesosDto,
  QueryRelacionesDto,
} from './dto/gii.dto';

const P = (
  pagina: string,
  permiso: PermisoOptions['permiso'] = 'seleccionar',
): PermisoOptions => ({ sistema: 'GII', pagina, permiso });

@ApiTags('GII - Gestion de Impacto Integrado')
@Controller('gii')
export class GiiController {
  constructor(private readonly gii: GiiService) {}

  /** Objetivos analizados (SIGESP ERP v3, gestionsigesp...). */
  @Get('objetivos')
  @RequierePermiso(P('impacto'))
  @ApiOperation({ summary: 'Objetivos analizados disponibles' })
  objetivos() {
    return this.gii.objetivos();
  }

  /** Indicadores globales del grafo. */
  @Get('resumen')
  @RequierePermiso(P('impacto'))
  @ApiOperation({ summary: 'Indicadores del grafo por objetivo' })
  resumen(@Query() dto: QueryObjetivoDto) {
    return this.gii.resumen(dto.objetivo);
  }

  /** Modulos del objetivo con procesos, eventos y escenarios. */
  @Get('modulos')
  @RequierePermiso(P('impacto'))
  @ApiOperation({ summary: 'Modulos analizados con su volumen de eventos' })
  modulos(@Query() dto: QueryModulosDto) {
    return this.gii.modulos(dto.objetivo, dto.texto);
  }

  /** Procesos documentados del modulo (o clases si no hay documentacion). */
  @Get('procesos')
  @RequierePermiso(P('impacto'))
  @ApiOperation({ summary: 'Procesos documentados de un modulo' })
  procesos(@Query() dto: QueryProcesosDto) {
    return this.gii.procesos(dto.modulo);
  }

  /** Eventos del proceso o de la clase, incluyendo delegados. */
  @Get('eventos')
  @RequierePermiso(P('impacto'))
  @ApiOperation({ summary: 'Eventos (metodos) con sus tablas y llamadas' })
  eventos(@Query() dto: QueryEventosDto) {
    return this.gii.eventos(dto.proceso, dto.clase);
  }

  /** Checklist de impacto del nodo seleccionado. */
  @Post('checklist')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso(P('impacto'))
  @ApiOperation({ summary: 'Modulos que deben probarse ante el cambio' })
  checklist(@Body() dto: ChecklistDto) {
    return this.gii.checklist(dto);
  }

  /** Modulos y procesos documentados relacionados. */
  @Get('relaciones')
  @RequierePermiso(P('impacto'))
  @ApiOperation({ summary: 'Modulos y procesos relacionados con el nodo' })
  relaciones(@Query() dto: QueryRelacionesDto) {
    return this.gii.relaciones(dto);
  }

  /** Escenarios de regresion que cubren el modulo. */
  @Get('escenarios')
  @RequierePermiso(P('impacto'))
  @ApiOperation({ summary: 'Escenarios de regresion del modulo' })
  escenarios(@Query() dto: QueryEscenariosDto) {
    return this.gii.escenarios(dto.modulo, dto.limite);
  }

  /* ==================== Fase 2: incidencias de Soporte ==================== */

  /** Tickets de Soporte con el avance de su checklist. */
  @Get('incidencias')
  @RequierePermiso(P('incidencias'))
  @ApiOperation({ summary: 'Tickets de Soporte con avance del checklist' })
  incidencias(@Query() dto: QueryIncidenciasDto) {
    return this.gii.incidencias(dto);
  }

  /** Ficha de impacto de un ticket. */
  @Get('incidencias/:id')
  @RequierePermiso(P('incidencias'))
  @ApiOperation({ summary: 'Ticket con su checklist de impacto' })
  ficha(@Param('id', ParseIntPipe) id: number) {
    return this.gii.fichaTicket(id);
  }

  /** Genera y guarda el checklist del ticket. */
  @Post('incidencias/:id/checklist')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso(P('incidencias', 'insertar'))
  @ApiOperation({ summary: 'Generar checklist del ticket desde un nodo' })
  generarChecklist(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ChecklistDto,
  ) {
    return this.gii.generarChecklistTicket(id, dto);
  }

  /** Marca un impacto como probado, descartado o pendiente. */
  @Patch('impactos/:id')
  @RequierePermiso(P('incidencias', 'actualizar'))
  @ApiOperation({ summary: 'Actualizar estado de un impacto' })
  actualizarImpacto(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarImpactoDto,
    @Req() req: Request,
  ) {
    const login = String((req as any).user?.login ?? '');
    return this.gii.actualizarImpacto(id, dto, login);
  }
}
