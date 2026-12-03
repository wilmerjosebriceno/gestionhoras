import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { RequierePermiso, PermisoOptions } from '../common/decorators/requiere-permiso.decorator';
import { GcdService, UsuarioGestor } from './gcd.service';
import {
  ActualizarCambioDto,
  ActualizarModuloDto,
  ActualizarPersonaDto,
  ActualizarProcesoDto,
  ActualizarVersionDto,
  CrearCambioDto,
  CrearModuloDto,
  CrearPersonaDto,
  CrearProcesoDto,
  CrearRolDto,
  CrearVersionDto,
  GuardarDocumentacionDto,
  QueryCambioDto,
  QueryDocumentacionDto,
  QueryVersionDto,
  TransicionDto,
} from './dto/gcd.dto';

const P = (pagina: string, permiso: PermisoOptions['permiso'] = 'seleccionar'): PermisoOptions => ({
  sistema: 'GCD',
  pagina,
  permiso,
});

const actorDe = (req: Request): UsuarioGestor => {
  const u = (req as any).user ?? {};
  return {
    sub: String(u.sub ?? ''),
    login: String(u.login ?? ''),
    adminUser: Number(u.adminUser ?? 0),
  };
};

@ApiTags('GCD - Gestión de Cambios y Documentación')
@Controller('gcd')
export class GcdController {
  constructor(private readonly gcd: GcdService) {}

  /** Catálogos compartidos para selects (cualquier usuario autenticado). */
  @Get('catalogos')
  catalogos() {
    return this.gcd.catalogos();
  }

  /* ==================== Módulos ==================== */

  @Get('modulos')
  @RequierePermiso(P('catalogos'))
  listarModulos() {
    return this.gcd.listarModulos();
  }

  @Post('modulos')
  @RequierePermiso(P('catalogos', 'insertar'))
  crearModulo(@Body() dto: CrearModuloDto) {
    return this.gcd.crearModulo(dto);
  }

  @Patch('modulos/:id')
  @RequierePermiso(P('catalogos', 'actualizar'))
  actualizarModulo(@Param('id') id: string, @Body() dto: ActualizarModuloDto) {
    return this.gcd.actualizarModulo(Number(id), dto);
  }

  @Delete('modulos/:id')
  @RequierePermiso(P('catalogos', 'eliminar'))
  eliminarModulo(@Param('id') id: string) {
    return this.gcd.eliminarModulo(Number(id));
  }

  /* ==================== Procesos ==================== */

  @Get('procesos')
  @RequierePermiso(P('catalogos'))
  listarProcesos(@Query('idModulo') idModulo?: string) {
    return this.gcd.listarProcesos(idModulo ? Number(idModulo) : undefined);
  }

  @Post('procesos')
  @RequierePermiso(P('catalogos', 'insertar'))
  crearProceso(@Body() dto: CrearProcesoDto) {
    return this.gcd.crearProceso(dto);
  }

  @Patch('procesos/:id')
  @RequierePermiso(P('catalogos', 'actualizar'))
  actualizarProceso(@Param('id') id: string, @Body() dto: ActualizarProcesoDto) {
    return this.gcd.actualizarProceso(Number(id), dto);
  }

  @Delete('procesos/:id')
  @RequierePermiso(P('catalogos', 'eliminar'))
  eliminarProceso(@Param('id') id: string) {
    return this.gcd.eliminarProceso(Number(id));
  }

  /* ==================== Personas ==================== */

  @Get('personas')
  @RequierePermiso(P('catalogos'))
  listarPersonas() {
    return this.gcd.listarPersonas();
  }

  @Post('personas')
  @RequierePermiso(P('catalogos', 'insertar'))
  crearPersona(@Body() dto: CrearPersonaDto) {
    return this.gcd.crearPersona(dto);
  }

  @Patch('personas/:id')
  @RequierePermiso(P('catalogos', 'actualizar'))
  actualizarPersona(@Param('id') id: string, @Body() dto: ActualizarPersonaDto) {
    return this.gcd.actualizarPersona(Number(id), dto);
  }

  @Delete('personas/:id')
  @RequierePermiso(P('catalogos', 'eliminar'))
  eliminarPersona(@Param('id') id: string) {
    return this.gcd.eliminarPersona(Number(id));
  }

  /* ==================== Roles ==================== */

  @Get('roles')
  @RequierePermiso(P('catalogos'))
  listarRoles() {
    return this.gcd.listarRoles();
  }

  @Post('roles')
  @RequierePermiso(P('catalogos', 'insertar'))
  crearRol(@Body() dto: CrearRolDto) {
    return this.gcd.crearRol(dto);
  }

  /* ==================== Versiones ==================== */

  @Get('versiones')
  @RequierePermiso(P('versiones'))
  listarVersiones(@Query() dto: QueryVersionDto) {
    return this.gcd.listarVersiones(dto);
  }

  @Get('versiones/siguiente-numero')
  @RequierePermiso(P('versiones'))
  siguienteNumero() {
    return this.gcd.siguienteNumeroVersion();
  }

  @Get('versiones/:id')
  @RequierePermiso(P('versiones'))
  obtenerVersion(@Param('id') id: string) {
    return this.gcd.obtenerVersion(Number(id));
  }

  @Post('versiones')
  @RequierePermiso(P('versiones', 'insertar'))
  crearVersion(@Body() dto: CrearVersionDto, @Req() req: Request) {
    return this.gcd.crearVersion(dto, actorDe(req));
  }

  @Patch('versiones/:id')
  @RequierePermiso(P('versiones', 'actualizar'))
  actualizarVersion(@Param('id') id: string, @Body() dto: ActualizarVersionDto) {
    return this.gcd.actualizarVersion(Number(id), dto);
  }

  @Delete('versiones/:id')
  @RequierePermiso(P('versiones', 'eliminar'))
  eliminarVersion(@Param('id') id: string) {
    return this.gcd.eliminarVersion(Number(id));
  }

  @Post('versiones/:id/publicar')
  @RequierePermiso(P('versiones', 'actualizar'))
  publicarVersion(@Param('id') id: string, @Req() req: Request) {
    return this.gcd.publicarVersion(Number(id), actorDe(req));
  }

  @Get('versiones/:id/release-notes')
  @RequierePermiso(P('versiones'))
  releaseNotes(@Param('id') id: string) {
    return this.gcd.releaseNotes(Number(id));
  }

  /* ==================== Cambios ==================== */

  @Get('cambios')
  @RequierePermiso(P('cambios'))
  listarCambios(@Query() dto: QueryCambioDto) {
    return this.gcd.listarCambios(dto);
  }

  @Get('cambios/:id')
  @RequierePermiso(P('cambios'))
  obtenerCambio(@Param('id') id: string) {
    return this.gcd.obtenerCambio(Number(id));
  }

  @Post('cambios')
  @RequierePermiso(P('cambios', 'insertar'))
  crearCambio(@Body() dto: CrearCambioDto, @Req() req: Request) {
    return this.gcd.crearCambio(dto, actorDe(req));
  }

  @Patch('cambios/:id')
  @RequierePermiso(P('cambios', 'actualizar'))
  actualizarCambio(@Param('id') id: string, @Body() dto: ActualizarCambioDto) {
    return this.gcd.actualizarCambio(Number(id), dto);
  }

  @Delete('cambios/:id')
  @RequierePermiso(P('cambios', 'eliminar'))
  eliminarCambio(@Param('id') id: string) {
    return this.gcd.eliminarCambio(Number(id));
  }

  @Post('cambios/:id/transicion')
  @RequierePermiso(P('cambios', 'actualizar'))
  transicionar(@Param('id') id: string, @Body() dto: TransicionDto, @Req() req: Request) {
    return this.gcd.transicionar(Number(id), dto, actorDe(req));
  }

  @Get('cambios/:id/mantis')
  @RequierePermiso(P('cambios'))
  estadoMantis(@Param('id') id: string) {
    return this.gcd.estadoMantis(Number(id));
  }

  /* ==================== Documentación ==================== */

  @Get('cambios/:id/documentacion')
  @RequierePermiso(P('cambios'))
  documentacion(@Param('id') id: string) {
    return this.gcd.obtenerCambio(Number(id));
  }

  @Patch('cambios/:id/documentacion')
  @RequierePermiso(P('cambios', 'actualizar'))
  guardarDocumentacion(@Param('id') id: string, @Body() dto: GuardarDocumentacionDto, @Req() req: Request) {
    return this.gcd.guardarDocumentacion(Number(id), dto, actorDe(req));
  }

  @Post('cambios/:id/documentacion/publicar')
  @RequierePermiso(P('cambios', 'actualizar'))
  publicarDocumentacion(@Param('id') id: string) {
    return this.gcd.publicarDocumentacion(Number(id));
  }

  /* ==================== Base de conocimiento (consultores) ==================== */

  @Get('documentacion')
  @RequierePermiso(P('documentacion'))
  listarDocumentacion(@Query() dto: QueryDocumentacionDto) {
    return this.gcd.listarDocumentacion(dto);
  }

  /* ==================== Dashboard ==================== */

  @Get('dashboard')
  @RequierePermiso(P('dashboard'))
  dashboard() {
    return this.gcd.dashboard();
  }
}
