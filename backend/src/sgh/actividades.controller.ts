import {
  Controller,
  Get,
  Post,
  Body,
  Put,
  Delete,
  Param,
  ParseIntPipe,
  Query,
  Req,
  Res,
  UseInterceptors,
  UploadedFiles,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { ActividadesService } from './actividades.service';
import { ActivityAttachmentsService } from './activity-attachments.service';
import { PdfReportsService } from './pdf-reports.service';
import { ReporteModeloService } from './reporte-modelo.service';
import {
  CreateActividadDto,
  UpdateActividadDto,
  AnularActividadDto,
} from './dto/actividad.dto';

@ApiTags('SGH - Actividades')
@Controller('sgh/actividades')
export class ActividadesController {
  constructor(
    private readonly actividades: ActividadesService,
    private readonly adjuntos: ActivityAttachmentsService,
    private readonly pdf: PdfReportsService,
    private readonly modelo: ReporteModeloService,
  ) {}

  @Get()
  getCatalogo(
    @Query('numdoc') numdoc?: string,
    @Query('fecini') fecini?: string,
    @Query('fecfin') fecfin?: string,
    @Query('cliente') cliente?: string,
    @Query('idClient') idClient?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Req() req?: any,
  ) {
    const login = (req?.user as any)?.login;
    return this.actividades.getCatalogo(
      numdoc,
      fecini,
      fecfin,
      cliente,
      idClient ? Number(idClient) : undefined,
      login,
      page ? Number(page) : undefined,
      pageSize ? Number(pageSize) : undefined,
    );
  }

  @Get('reporte')
  reporte(
    @Query('fecini') fecini?: string,
    @Query('fecfin') fecfin?: string,
    @Query('idType') idType?: string,
    @Query('idProcess') idProcess?: string,
    @Query('idUser') idUser?: string,
    @Query('idClient') idClient?: string,
    @Query('online') online?: string,
    @Req() req?: any,
  ) {
    const login = (req?.user as any)?.login;
    return this.actividades.reporteActividades({
      fecini,
      fecfin,
      idType: idType ? Number(idType) : undefined,
      idProcess: idProcess ? Number(idProcess) : undefined,
      idUser: idUser ? Number(idUser) : undefined,
      idClient: idClient ? Number(idClient) : undefined,
      online: online !== undefined && online !== '' ? Number(online) : undefined,
    }, login);
  }

  /**
   * Descarga en un unico ZIP los adjuntos de todas las actividades que
   * cumplen los filtros del reporte. Se apoya en `reporteActividades` para
   * aplicar la misma regla de rol: un no administrador solo obtiene sus
   * propias actividades.
   */
  @Get('reporte/adjuntos/zip')
  async descargarAdjuntosReporte(
    @Query('fecini') fecini?: string,
    @Query('fecfin') fecfin?: string,
    @Query('idType') idType?: string,
    @Query('idProcess') idProcess?: string,
    @Query('idUser') idUser?: string,
    @Query('idClient') idClient?: string,
    @Query('online') online?: string,
    @Req() req?: any,
    @Res() res?: Response,
  ) {
    if (!res) return;
    const login = (req?.user as any)?.login;
    const filas = await this.actividades.reporteActividades({
      fecini,
      fecfin,
      idType: idType ? Number(idType) : undefined,
      idProcess: idProcess ? Number(idProcess) : undefined,
      idUser: idUser ? Number(idUser) : undefined,
      idClient: idClient ? Number(idClient) : undefined,
      online: online !== undefined && online !== '' ? Number(online) : undefined,
    }, login);

    // El reporte trae una fila por detalle: se deduplica por actividad.
    const unicas = new Map<number, { idActivity: number; numdoc?: string }>();
    for (const f of filas) {
      if (!unicas.has(f.idActivity)) {
        unicas.set(f.idActivity, { idActivity: f.idActivity, numdoc: f.numdoc });
      }
    }

    const { archivo } = await this.adjuntos.zipDeActividades([...unicas.values()]);

    archivo.on('error', (err: Error) => {
      if (!res.headersSent) {
        res.status(500).json({ message: 'Error al generar el ZIP', detalle: err.message });
      } else {
        res.end();
      }
    });

    const desde = String(fecini || '').replace(/[^0-9-]/g, '');
    const hasta = String(fecfin || '').replace(/[^0-9-]/g, '');
    const sufijo = desde && hasta ? `-${desde}_${hasta}` : '';

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="adjuntos-reporte${sufijo}.zip"`);
    archivo.pipe(res);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.actividades.getDetailActivity(id);
  }

  @Get('reporte/pdf')
  async pdfReporte(
    @Query('fecini') fecini?: string,
    @Query('fecfin') fecfin?: string,
    @Query('idType') idType?: string,
    @Query('idProcess') idProcess?: string,
    @Query('idUser') idUser?: string,
    @Query('idClient') idClient?: string,
    @Query('online') online?: string,
    @Req() req?: any,
    @Res() res?: Response,
  ) {
    const login = (req?.user as any)?.login;
    const filas = await this.actividades.reporteActividades({
      fecini,
      fecfin,
      idType: idType ? Number(idType) : undefined,
      idProcess: idProcess ? Number(idProcess) : undefined,
      idUser: idUser ? Number(idUser) : undefined,
      idClient: idClient ? Number(idClient) : undefined,
      online: online !== undefined && online !== '' ? Number(online) : undefined,
    }, login);
    if (!res) return;
    const buf = await this.pdf.reporte(filas);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="reporte-actividades.pdf"');
    res.send(buf);
  }

  /** Excel con el modelo "Resumen de Horas": 3 hojas. */
  @Get('reporte/modelo/xlsx')
  async modeloExcel(
    @Query('fecini') fecini?: string,
    @Query('fecfin') fecfin?: string,
    @Query('idType') idType?: string,
    @Query('idProcess') idProcess?: string,
    @Query('idUser') idUser?: string,
    @Query('idClient') idClient?: string,
    @Query('online') online?: string,
    @Query('tarifaInterna') tarifaInterna?: string,
    @Query('tarifaConsultoria') tarifaConsultoria?: string,
    @Req() req?: any,
    @Res() res?: Response,
  ) {
    if (!res) return;
    const login = (req?.user as any)?.login;
    const { buffer, nombre } = await this.modelo.generarExcel({
      fecini,
      fecfin,
      idType: idType ? Number(idType) : undefined,
      idProcess: idProcess ? Number(idProcess) : undefined,
      idUser: idUser ? Number(idUser) : undefined,
      idClient: idClient ? Number(idClient) : undefined,
      online: online !== undefined && online !== '' ? Number(online) : undefined,
      tarifaInterna: tarifaInterna ? Number(tarifaInterna) : undefined,
      tarifaConsultoria: tarifaConsultoria
        ? Number(tarifaConsultoria)
        : undefined,
      login,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.send(buffer);
  }

  /** PDF del "Resumen por Nota" con el modelo de horas. */
  @Get('reporte/modelo/pdf')
  async modeloPdf(
    @Query('fecini') fecini?: string,
    @Query('fecfin') fecfin?: string,
    @Query('idType') idType?: string,
    @Query('idProcess') idProcess?: string,
    @Query('idUser') idUser?: string,
    @Query('idClient') idClient?: string,
    @Query('online') online?: string,
    @Query('tarifaInterna') tarifaInterna?: string,
    @Req() req?: any,
    @Res() res?: Response,
  ) {
    if (!res) return;
    const login = (req?.user as any)?.login;
    const { buffer, nombre } = await this.modelo.generarPdf({
      fecini,
      fecfin,
      idType: idType ? Number(idType) : undefined,
      idProcess: idProcess ? Number(idProcess) : undefined,
      idUser: idUser ? Number(idUser) : undefined,
      idClient: idClient ? Number(idClient) : undefined,
      online: online !== undefined && online !== '' ? Number(online) : undefined,
      tarifaInterna: tarifaInterna ? Number(tarifaInterna) : undefined,
      login,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.send(buffer);
  }

  @Get(':id/pdf')
  async pdfActividad(@Param('id', ParseIntPipe) id: number, @Res() res?: Response) {
    const actividad = await this.actividades.getDetailActivity(id);
    if (!res) return;
    const buf = await this.pdf.actividad(actividad);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="actividad-${actividad.numdoc}.pdf"`);
    res.send(buf);
  }

  @Post(':id/recalcular')
  recalcular(@Param('id', ParseIntPipe) id: number) {
    return this.actividades.recalcularProyecto(id);
  }

  @Post()
  create(@Body() dto: CreateActividadDto) {
    return this.actividades.create(dto);
  }

  @Put(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateActividadDto, @Req() req?: any) {
    const user = (req?.user as any) || {};
    return this.actividades.update(id, dto, user.login, user.adminUser === 1);
  }

  @Post(':id/anular')
  anular(@Param('id', ParseIntPipe) id: number, @Body() dto: AnularActividadDto, @Req() req?: any) {
    const user = (req?.user as any) || {};
    return this.actividades.anular(id, dto, user.login, user.adminUser === 1);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @Req() req?: any) {
    const user = (req?.user as any) || {};
    return this.actividades.remove(id, user.login, user.adminUser === 1);
  }

  /* ==================== Documentos adjuntos ==================== */

  /** Lista los adjuntos vigentes de la actividad. */
  @Get(':id/attachments')
  listarAdjuntos(@Param('id', ParseIntPipe) id: number) {
    return this.adjuntos.listar(id);
  }

  /** Descarga todos los adjuntos de la actividad en un único ZIP. */
  @Get(':id/attachments/zip')
  async descargarAdjuntosZip(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    const { archivo, nombre } = await this.adjuntos.zipDeActividad(id);
    archivo.on('error', (err: Error) => {
      if (!res.headersSent) {
        res.status(500).json({ message: 'Error al generar el ZIP', detalle: err.message });
      } else {
        res.end();
      }
    });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    archivo.pipe(res);
  }

  /** Sube uno o varios archivos (PDF/JPG/PNG, campo `archivos`). */
  @Post(':id/attachments')
  @UseInterceptors(
    FilesInterceptor('archivos', 10, {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  adjuntar(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFiles() archivos: Express.Multer.File[],
    @Req() req?: any,
  ) {
    const login = (req?.user as any)?.login;
    return this.adjuntos.agregar(id, archivos ?? [], login);
  }

  /** Descarga un adjunto con sesión. */
  @Get(':id/attachments/:adjuntoId')
  async descargarAdjunto(
    @Param('id', ParseIntPipe) id: number,
    @Param('adjuntoId', ParseIntPipe) adjuntoId: number,
    @Res() res: Response,
  ) {
    const adjunto = await this.adjuntos.rutaDescarga(id, adjuntoId);
    res.download(adjunto.ruta, adjunto.nombre);
  }

  /** Elimina un adjunto (baja lógica + borrado físico). */
  @Delete(':id/attachments/:adjuntoId')
  eliminarAdjunto(
    @Param('id', ParseIntPipe) id: number,
    @Param('adjuntoId', ParseIntPipe) adjuntoId: number,
  ) {
    return this.adjuntos.eliminar(id, adjuntoId);
  }
}
