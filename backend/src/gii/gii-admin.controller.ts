import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  PermisoOptions,
  RequierePermiso,
} from '../common/decorators/requiere-permiso.decorator';
import { GiiAdminService } from './gii-admin.service';
import {
  ActualizarRelacionDto,
  CrearRelacionDto,
  ImportarRelacionesDto,
  QueryMetricasDto,
  QueryRelacionesAdminDto,
} from './dto/gii-admin.dto';

const P = (
  pagina: string,
  permiso: PermisoOptions['permiso'] = 'seleccionar',
): PermisoOptions => ({ sistema: 'GII', pagina, permiso });

@ApiTags('GII - Administracion del grafo')
@Controller('gii/admin')
export class GiiAdminController {
  constructor(private readonly admin: GiiAdminService) {}

  @Get('estado')
  @RequierePermiso(P('admin'))
  @ApiOperation({ summary: 'Estado del grafo por objetivo' })
  estado() {
    return this.admin.estado();
  }

  @Get('relaciones')
  @RequierePermiso(P('admin'))
  @ApiOperation({ summary: 'Relaciones paginadas para curaduria' })
  relaciones(@Query() dto: QueryRelacionesAdminDto) {
    return this.admin.relaciones(dto);
  }

  @Post('relaciones')
  @RequierePermiso(P('admin', 'insertar'))
  @ApiOperation({ summary: 'Crear o actualizar una relacion' })
  crear(@Body() dto: CrearRelacionDto) {
    return this.admin.crear(dto);
  }

  @Patch('relaciones/:id')
  @RequierePermiso(P('admin', 'actualizar'))
  @ApiOperation({ summary: 'Actualizar confianza, fuente o baja logica' })
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarRelacionDto,
  ) {
    return this.admin.actualizar(id, dto);
  }

  @Get('relaciones/export')
  @RequierePermiso(P('admin'))
  @ApiOperation({ summary: 'Exportar relaciones a CSV' })
  exportar(@Query() dto: QueryMetricasDto) {
    return this.admin.exportar(dto.objetivo);
  }

  @Post('relaciones/import')
  @RequierePermiso(P('admin', 'insertar'))
  @ApiOperation({ summary: 'Importar relaciones desde CSV' })
  importar(@Body() dto: ImportarRelacionesDto) {
    return this.admin.importar(dto.csv);
  }
}
