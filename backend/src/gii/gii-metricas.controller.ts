import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  PermisoOptions,
  RequierePermiso,
} from '../common/decorators/requiere-permiso.decorator';
import { GiiMetricasService } from './gii-metricas.service';
import { QueryMetricasDto } from './dto/gii-admin.dto';

const P = (
  pagina: string,
  permiso: PermisoOptions['permiso'] = 'seleccionar',
): PermisoOptions => ({ sistema: 'GII', pagina, permiso });

@ApiTags('GII - Metricas')
@Controller('gii/metricas')
export class GiiMetricasController {
  constructor(private readonly metricas: GiiMetricasService) {}

  @Get('resumen')
  @RequierePermiso(P('metricas'))
  @ApiOperation({ summary: 'Indicadores globales del analisis de impacto' })
  resumen(@Query() dto: QueryMetricasDto) {
    return this.metricas.resumen(dto.objetivo);
  }

  @Get('cobertura')
  @RequierePermiso(P('metricas'))
  @ApiOperation({ summary: 'Cobertura de escenarios por modulo' })
  cobertura(@Query() dto: QueryMetricasDto) {
    return this.metricas.cobertura(dto.objetivo);
  }

  @Get('omision')
  @RequierePermiso(P('metricas'))
  @ApiOperation({ summary: 'Descartes sin justificacion suficiente' })
  omision() {
    return this.metricas.omision();
  }

  @Get('reincidencia')
  @RequierePermiso(P('metricas'))
  @ApiOperation({ summary: 'Artefactos con incidencias repetidas' })
  reincidencia() {
    return this.metricas.reincidencia();
  }

  @Get('incidencias-modulo')
  @RequierePermiso(P('metricas'))
  @ApiOperation({ summary: 'Incidencias por modulo reportado' })
  incidenciasModulo() {
    return this.metricas.incidenciasModulo();
  }

  @Get('impactos-modulo')
  @RequierePermiso(P('metricas'))
  @ApiOperation({ summary: 'Impactos registrados por modulo' })
  impactosModulo() {
    return this.metricas.impactosModulo();
  }
}
