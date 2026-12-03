import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, Repository } from 'typeorm';
import * as ExcelJS from 'exceljs';
import { ActividadesService } from './actividades.service';
import { PdfReportsService } from './pdf-reports.service';
import { ScrinActivity } from './entities/scrin-activity.entity';
import {
  ConsultoriaModelo,
  DetalleModelo,
  ResumenModelo,
  ResumenNotaModelo,
} from './reporte-modelo.types';

export interface ModeloFiltros {
  fecini?: string;
  fecfin?: string;
  idType?: number;
  idProcess?: number;
  idUser?: number;
  idClient?: number;
  online?: number;
  tarifaInterna?: number;
  tarifaConsultoria?: number;
  login?: string;
}

interface FilaReporteModelo {
  idActivity: number;
  idUser?: number;
  numdoc: string;
  name?: string;
  nameType?: string;
  nameProcess?: string;
  nameUser?: string;
  dateDocument?: string | Date;
  situation?: string;
  detalleNota?: string;
  note?: string;
  hours?: number | string;
  status?: number;
}

const AZUL = 'FF1E3A5F';
const GRIS = 'FF4A5568';
const KPI = 'FFEDF2F7';
const ALTERNO = 'FFF4F7FA';
const TOTAL = 'FFE2E8F0';
const TEXTO = 'FF1A202C';
const BORDE_COLOR = 'FFB8C2CC';

/**
 * Genera el "Resumen de Horas" con el modelo del archivo Excel de referencia:
 *
 *   1. Resumen por Nota    -> una fila por nota, tarifa interna.
 *   2. Consultoría         -> una fila por actividad de tipo Servicio Consultoría.
 *   3. Detalle Original    -> segmentos de Scrin con inicio/fin/minutos.
 *
 * El PDF solo incluye el Resumen por Nota.
 */
@Injectable()
export class ReporteModeloService {
  constructor(
    private readonly actividades: ActividadesService,
    private readonly pdf: PdfReportsService,
    @InjectRepository(ScrinActivity)
    private readonly scrinRepo: Repository<ScrinActivity>,
  ) {}

  async generarExcel(filtros: ModeloFiltros): Promise<{
    buffer: Buffer;
    nombre: string;
    detalleIncluido: boolean;
  }> {
    const { desde, hasta } = this.rango(filtros);
    const filas = await this.filas(filtros, desde, hasta);
    if (!filas.length) {
      throw new NotFoundException('No hay registros para los filtros seleccionados');
    }

    const tarifaInterna = this.tarifa(filtros.tarifaInterna, 6);
    const tarifaConsultoria = this.tarifa(filtros.tarifaConsultoria, 30);

    const scrin = await this.scrinRows(filas, desde, hasta);
    const resumen = this.construirResumen(
      filas,
      scrin,
      tarifaInterna,
      desde,
      hasta,
    );
    const consultoria = this.construirConsultoria(filas, tarifaConsultoria);
    const detalle = this.mapearDetalle(scrin, tarifaInterna);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'SIGESP';
    wb.created = new Date();
    wb.calcProperties.fullCalcOnLoad = true;

    this.hojaResumen(wb, resumen);
    this.hojaConsultoria(wb, consultoria, this.mes(hasta), hasta.slice(0, 4));
    if (detalle.length) this.hojaDetalle(wb, detalle);

    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    return {
      buffer,
      nombre: this.nombreArchivo(resumen, 'xlsx'),
      detalleIncluido: detalle.length > 0,
    };
  }

  async generarPdf(filtros: ModeloFiltros): Promise<{
    buffer: Buffer;
    nombre: string;
  }> {
    const { desde, hasta } = this.rango(filtros);
    const filas = await this.filas(filtros, desde, hasta);
    if (!filas.length) {
      throw new NotFoundException('No hay registros para los filtros seleccionados');
    }

    const resumen = this.construirResumen(
      filas,
      await this.scrinRows(filas, desde, hasta),
      this.tarifa(filtros.tarifaInterna, 6),
      desde,
      hasta,
    );
    const buffer = await this.pdf.modeloResumen(resumen);
    return { buffer, nombre: this.nombreArchivo(resumen, 'pdf') };
  }

  /* ==================== Datos ==================== */

  private async filas(
    filtros: ModeloFiltros,
    desde: string,
    hasta: string,
  ): Promise<FilaReporteModelo[]> {
    const filas = await this.actividades.reporteActividades(
      {
        fecini: desde,
        fecfin: hasta,
        idType: filtros.idType,
        idProcess: filtros.idProcess,
        idUser: filtros.idUser,
        idClient: filtros.idClient,
        online: filtros.online,
      },
      filtros.login,
    );
    return filas as FilaReporteModelo[];
  }

  private construirResumen(
    filas: FilaReporteModelo[],
    scrin: ScrinActivity[],
    tarifa: number,
    desde: string,
    hasta: string,
  ): ResumenModelo {
    // Agregado de los segmentos de Scrin por nota + empleado. El modelo del
    // archivo cuenta registros y minutos desde el detalle original, no desde
    // las filas de actividad.
    const porNotaScrin = new Map<
      string,
      { registros: number; minutos: number; proyectos: Set<string> }
    >();
    for (const r of scrin) {
      const key = `${this.claveNota(r.note)}\u0000${String(
        r.employeeName || '',
      )
        .trim()
        .toUpperCase()}`;
      let g = porNotaScrin.get(key);
      if (!g) {
        g = { registros: 0, minutos: 0, proyectos: new Set<string>() };
        porNotaScrin.set(key, g);
      }
      g.registros++;
      g.minutos += Number(r.durationMinutes) || 0;
      if (r.scrinProjectName) g.proyectos.add(r.scrinProjectName);
    }

    const mapa = new Map<
      string,
      {
        nota: string;
        empleado: string;
        clientes: Set<string>;
        registros: number;
        horas: number;
        scrin?: { registros: number; minutos: number; proyectos: Set<string> };
      }
    >();

    for (const f of filas) {
      if (Number(f.status) === 2) continue; // Anuladas fuera del resumen.
      const nota = String(f.detalleNota || f.note || '(sin nota)').trim();
      const empleado = String(f.nameUser || '').trim();
      const cliente = String(f.name || '').trim();
      const horas = Number(f.hours) || 0;
      const key = `${this.claveNota(nota)}\u0000${empleado.toUpperCase()}`;

      let grupo = mapa.get(key);
      if (!grupo) {
        grupo = {
          nota,
          empleado,
          clientes: new Set<string>(),
          registros: 0,
          horas: 0,
          scrin: porNotaScrin.get(key),
        };
        mapa.set(key, grupo);
      }
      if (cliente) grupo.clientes.add(cliente);
      grupo.registros++;
      grupo.horas += horas;
    }

    const resumen: ResumenNotaModelo[] = [...mapa.values()]
      .map((g) => {
        const s = g.scrin;
        const minutos = s ? s.minutos : Math.round(g.horas * 60);
        const horas = s ? this.redondear(s.minutos / 60) : this.redondear(g.horas);
        const clientes =
          s && s.proyectos.size
            ? [...s.proyectos]
                .sort((a, b) => a.localeCompare(b, 'es'))
                .join(' / ')
            : [...g.clientes]
                .sort((a, b) => a.localeCompare(b, 'es'))
                .join(' / ') || '—';
        return {
          nota: g.nota,
          empleado: g.empleado,
          clientes,
          registros: s ? s.registros : g.registros,
          minutos,
          horas,
          tarifa,
          monto: this.redondear(horas * tarifa),
        };
      })
      .sort((a, b) => b.minutos - a.minutos || a.nota.localeCompare(b.nota, 'es'));

    return {
      desde: this.fecha(desde),
      hasta: this.fecha(hasta),
      empleados: this.listaUnica(filas.map((f) => f.nameUser)),
      tarifa,
      filas: resumen,
      totalRegistros: resumen.reduce((a, f) => a + f.registros, 0),
      totalMinutos: resumen.reduce((a, f) => a + f.minutos, 0),
      totalHoras: this.redondear(resumen.reduce((a, f) => a + f.horas, 0)),
      totalMonto: this.redondear(resumen.reduce((a, f) => a + f.monto, 0)),
    };
  }

  private construirConsultoria(
    filas: FilaReporteModelo[],
    tarifa: number,
  ): {
    filas: ConsultoriaModelo[];
    clientes: string;
    consultores: string;
    tarifa: number;
    totalHoras: number;
    totalMonto: number;
  } {
    const rows = filas
      .filter((f) => Number(f.status) !== 2)
      .filter((f) => this.esConsultoria(f.nameType))
      .map((f) => {
        const horas = this.redondear(Number(f.hours) || 0);
        return {
          documento: String(f.numdoc || ''),
          fecha: this.fecha(f.dateDocument),
          cliente: String(f.name || ''),
          tipo: String(f.nameType || ''),
          proceso: String(f.nameProcess || ''),
          consultor: String(f.nameUser || ''),
          situacion: String(f.situation || ''),
          horas,
          tarifa,
          monto: this.redondear(horas * tarifa),
          nota: String(f.detalleNota || f.note || ''),
          _orden: String(f.dateDocument || '').slice(0, 10),
        };
      })
      .sort(
        (a, b) =>
          a._orden.localeCompare(b._orden) ||
          a.documento.localeCompare(b.documento),
      )
      .map(({ _orden, ...fila }) => fila);

    return {
      filas: rows,
      clientes: this.listaUnica(rows.map((f) => f.cliente)),
      consultores: this.listaUnica(rows.map((f) => f.consultor)),
      tarifa,
      totalHoras: this.redondear(rows.reduce((a, f) => a + f.horas, 0)),
      totalMonto: this.redondear(rows.reduce((a, f) => a + f.monto, 0)),
    };
  }

  private async scrinRows(
    filas: FilaReporteModelo[],
    desde: string,
    hasta: string,
  ): Promise<ScrinActivity[]> {
    const ids = [
      ...new Set(
        filas
          .map((f) => Number(f.idUser))
          .filter((n) => Number.isInteger(n) && n > 0),
      ),
    ];
    if (!ids.length) return [];

    return this.scrinRepo.find({
      where: {
        dateActivity: Between(desde, hasta),
        idUser: In(ids),
        syncStatus: 1,
      },
      order: { dateActivity: 'DESC', hourIni: 'DESC' },
    });
  }

  private mapearDetalle(
    rows: ScrinActivity[],
    tarifa: number,
  ): DetalleModelo[] {
    return rows.map((r) => {
      const minutos = Number(r.durationMinutes) || 0;
      const horas = this.redondear(minutos / 60);
      return {
        usuario: r.employeeName || '',
        estado: r.syncStatus === 1 ? 'Procesada' : 'Pendiente',
        proyectoScrin: r.scrinProjectName || '',
        empleado: r.employeeName || '',
        fecha: this.fecha(r.dateActivity),
        inicio: r.hourIni || '',
        fin: r.hourFin || '',
        minutos,
        horas,
        tarifa,
        monto: this.redondear(horas * tarifa),
        offline: r.offline ? 'Sí' : 'No',
        nota: r.note || '',
      };
    });
  }

  /* ==================== Excel ==================== */

  private hojaResumen(wb: ExcelJS.Workbook, data: ResumenModelo): void {
    const ws = wb.addWorksheet('Resumen por Nota', {
      views: [{ state: 'frozen', ySplit: 7 }],
    });
    ws.columns = [
      { width: 69 },
      { width: 16 },
      { width: 24 },
      { width: 16 },
      { width: 14 },
      { width: 14 },
      { width: 15 },
      { width: 16 },
    ];

    this.titulo(
      ws,
      'A1',
      'Resumen de Horas por Nota — Monitor de Actividades y Presentaciones',
    );
    this.subtitulo(
      ws,
      'A2',
      `Empleado: ${data.empleados}  |  Período: ${data.desde} al ${data.hasta}  |  Tarifa actualizada: $${data.tarifa.toFixed(2)} / hora`,
    );

    this.kpi(ws, 'A4', 'Notas / Actividades', 'A5', data.filas.length, '#,##0');
    this.kpi(ws, 'B4', 'Total Registros', 'B5', data.totalRegistros, '#,##0');
    this.kpi(ws, 'E4', 'Total Minutos', 'E5', data.totalMinutos, '#,##0');
    this.kpi(ws, 'F4', 'Total Horas', 'F5', data.totalHoras, '#,##0.00');
    this.kpi(ws, 'H4', 'Total Monto USD', 'H5', data.totalMonto, '"$"#,##0.00');

    const headers = [
      'Nota',
      'Empleado',
      'Proyecto / Cliente',
      'Cant. Registros',
      'Minutos',
      'Horas',
      'Precio USD/h',
      'Monto USD',
    ];
    this.cabecera(ws, 7, headers, [0, 0, 0, 1, 1, 1, 1, 1]);

    data.filas.forEach((f, i) => {
      const r = 8 + i;
      const fill = i % 2 === 1 ? this.fill(ALTERNO) : undefined;
      const celdas = [
        f.nota,
        f.empleado,
        f.clientes,
        f.registros,
        f.minutos,
        f.horas,
        f.tarifa,
        undefined,
      ];
      celdas.forEach((v, j) => {
        const c = ws.getCell(r, j + 1);
        if (j === 7) {
          c.value = {
            formula: `ROUND(F${r}*G${r},2)`,
            result: f.monto,
          };
        } else {
          c.value = v;
        }
        c.font = this.font(10);
        c.border = this.borde();
        c.alignment = {
          vertical: 'middle',
          horizontal: j === 3 ? 'center' : j >= 4 ? 'right' : 'left',
        };
        if (fill) c.fill = fill;
      });
      ws.getCell(r, 4).numFmt = '#,##0';
      ws.getCell(r, 5).numFmt = '#,##0';
      ws.getCell(r, 6).numFmt = '#,##0.00';
      ws.getCell(r, 7).numFmt = '"$"#,##0.00';
      ws.getCell(r, 8).numFmt = '"$"#,##0.00';
      ws.getRow(r).height = 20;
    });

    const ultima = 7 + data.filas.length;
    const total = ultima + 1;
    this.filaTotal(ws, total, 'TOTAL GENERAL', ultima, 8, [
      { col: 'D', valor: data.totalRegistros, formato: '#,##0' },
      { col: 'E', valor: data.totalMinutos, formato: '#,##0' },
      { col: 'F', valor: data.totalHoras, formato: '#,##0.00' },
      { col: 'H', valor: data.totalMonto, formato: '"$"#,##0.00' },
    ]);

    ws.autoFilter = { from: 'A7', to: `H${ultima}` };
    this.pagina(ws, '7:7');
  }

  private hojaConsultoria(
    wb: ExcelJS.Workbook,
    data: {
      filas: ConsultoriaModelo[];
      clientes: string;
      consultores: string;
      tarifa: number;
      totalHoras: number;
      totalMonto: number;
    },
    mes: string,
    anio: string,
  ): void {
    const nombre = `Consultoria ${mes}`.slice(0, 31).trim();
    const ws = wb.addWorksheet(nombre, {
      views: [{ state: 'frozen', ySplit: 7 }],
    });
    ws.columns = [
      { width: 18 },
      { width: 14 },
      { width: 32 },
      { width: 22 },
      { width: 32 },
      { width: 15 },
      { width: 44 },
      { width: 12 },
      { width: 15 },
      { width: 16 },
      { width: 65 },
    ];

    this.titulo(
      ws,
      'A1',
      `Relación de Horas de Consultoría — ${mes} ${anio}`
        .replace(/\s+/g, ' ')
        .trim(),
    );
    const tarifa = data.tarifa;
    this.subtitulo(
      ws,
      'A2',
      `Cliente: ${data.clientes}  |  Consultor: ${data.consultores}  |  Tarifa: $${tarifa.toFixed(2)} / hora`,
    );

    this.kpi(ws, 'A4', 'Actividades', 'A5', data.filas.length, '#,##0');
    this.kpi(ws, 'D4', 'Total Horas', 'D5', data.totalHoras, '#,##0.00');
    this.kpi(ws, 'E4', 'Tarifa USD/h', 'E5', tarifa, '"$"#,##0.00');
    this.kpi(ws, 'F4', 'Total Consultoría USD', 'F5', data.totalMonto, '"$"#,##0.00');

    const headers = [
      'Documento',
      'Fecha',
      'Cliente',
      'Tipo',
      'Módulo / Proceso',
      'Consultor',
      'Situación',
      'Horas',
      'Precio USD/h',
      'Monto USD',
      'Nota / Detalle de Actividad',
    ];
    this.cabecera(ws, 7, headers, [0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 0]);

    if (!data.filas.length) {
      const c = ws.getCell(8, 1);
      c.value = 'Sin actividades de consultoría en el período';
      c.font = { ...this.font(10, false, GRIS, true), italic: true };
      ws.mergeCells(8, 1, 8, 11);
      this.pagina(ws, '7:7');
      return;
    }

    data.filas.forEach((f, i) => {
      const r = 8 + i;
      const fill = i % 2 === 1 ? this.fill(ALTERNO) : undefined;
      const celdas = [
        f.documento,
        f.fecha,
        f.cliente,
        f.tipo,
        f.proceso,
        f.consultor,
        f.situacion,
        f.horas,
        f.tarifa,
        undefined,
        f.nota,
      ];
      celdas.forEach((v, j) => {
        const c = ws.getCell(r, j + 1);
        if (j === 9) {
          c.value = {
            formula: `ROUND(H${r}*I${r},2)`,
            result: f.monto,
          };
        } else {
          c.value = v;
        }
        c.font = this.font(10);
        c.border = this.borde();
        c.alignment = {
          vertical: 'middle',
          horizontal: j === 1 || (j >= 7 && j <= 9) ? 'center' : 'left',
          wrapText: j === 10,
        };
        if (fill) c.fill = fill;
      });
      ws.getCell(r, 8).numFmt = '#,##0.00';
      ws.getCell(r, 9).numFmt = '"$"#,##0.00';
      ws.getCell(r, 10).numFmt = '"$"#,##0.00';
      ws.getRow(r).height = 20;
    });

    const ultima = 7 + data.filas.length;
    const total = ultima + 1;
    this.filaTotal(
      ws,
      total,
      `TOTAL CONSULTORÍA ${mes.toUpperCase()}`.trim(),
      ultima,
      11,
      [
        { col: 'H', valor: data.totalHoras, formato: '#,##0.00' },
        { col: 'J', valor: data.totalMonto, formato: '"$"#,##0.00' },
      ],
    );

    ws.autoFilter = { from: 'A7', to: `K${ultima}` };
    this.pagina(ws, '7:7');
  }

  private hojaDetalle(wb: ExcelJS.Workbook, data: DetalleModelo[]): void {
    const ws = wb.addWorksheet('Detalle Original', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });
    ws.columns = [
      { width: 14 },
      { width: 12 },
      { width: 18 },
      { width: 14 },
      { width: 13 },
      { width: 10 },
      { width: 10 },
      { width: 11 },
      { width: 10 },
      { width: 14 },
      { width: 14 },
      { width: 10 },
      { width: 65 },
    ];

    const headers = [
      'Usuario',
      'Estado',
      'Proyecto Scrin',
      'Empleado',
      'Fecha',
      'Inicio',
      'Fin',
      'Minutos',
      'Horas',
      'Precio USD/h',
      'Monto USD',
      'Offline',
      'Nota',
    ];
    this.cabecera(ws, 1, headers, [0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0]);

    data.forEach((f, i) => {
      const r = 2 + i;
      const fill = i % 2 === 1 ? this.fill(ALTERNO) : undefined;
      const celdas = [
        f.usuario,
        f.estado,
        f.proyectoScrin,
        f.empleado,
        f.fecha,
        f.inicio,
        f.fin,
        f.minutos,
        f.horas,
        f.tarifa,
        undefined,
        f.offline,
        f.nota,
      ];
      celdas.forEach((v, j) => {
        const c = ws.getCell(r, j + 1);
        if (j === 10) {
          c.value = {
            formula: `ROUND(I${r}*J${r},2)`,
            result: f.monto,
          };
        } else {
          c.value = v;
        }
        c.font = this.font(10);
        c.border = this.borde();
        c.alignment = {
          vertical: 'middle',
          horizontal: j === 1 || (j >= 4 && j <= 11) ? 'center' : 'left',
          wrapText: j === 12,
        };
        if (fill) c.fill = fill;
      });
      ws.getCell(r, 8).numFmt = '#,##0';
      ws.getCell(r, 9).numFmt = '#,##0.00';
      ws.getCell(r, 10).numFmt = '"$"#,##0.00';
      ws.getCell(r, 11).numFmt = '"$"#,##0.00';
      ws.getRow(r).height = 20;
    });

    ws.autoFilter = { from: 'A1', to: `M${1 + data.length}` };
    this.pagina(ws, '1:1');
  }

  /* ==================== Estilos ==================== */

  private titulo(ws: ExcelJS.Worksheet, celda: string, texto: string): void {
    const c = ws.getCell(celda);
    c.value = texto;
    c.font = this.font(14, true, AZUL);
    ws.getRow(1).height = 18.5;
  }

  private subtitulo(ws: ExcelJS.Worksheet, celda: string, texto: string): void {
    const c = ws.getCell(celda);
    c.value = texto;
    c.font = this.font(10, false, GRIS, true);
  }

  private kpi(
    ws: ExcelJS.Worksheet,
    celdaEtiqueta: string,
    etiqueta: string,
    celdaValor: string,
    valor: number,
    formato: string,
  ): void {
    const l = ws.getCell(celdaEtiqueta);
    l.value = etiqueta;
    l.font = this.font(9, true, GRIS);
    l.fill = this.fill(KPI);
    l.alignment = { horizontal: 'center', vertical: 'middle' };
    l.border = {
      top: this.lado(),
      left: this.lado(),
      right: this.lado(),
    };

    const v = ws.getCell(celdaValor);
    v.value = valor;
    v.numFmt = formato;
    v.font = this.font(13, true, AZUL);
    v.fill = this.fill(KPI);
    v.alignment = { horizontal: 'center', vertical: 'middle' };
    v.border = {
      bottom: this.lado(),
      left: this.lado(),
      right: this.lado(),
    };
  }

  private cabecera(
    ws: ExcelJS.Worksheet,
    fila: number,
    headers: string[],
    centrados: number[],
  ): void {
    headers.forEach((h, i) => {
      const c = ws.getCell(fila, i + 1);
      c.value = h;
      c.font = this.font(11, true, 'FFFFFFFF');
      c.fill = this.fill(AZUL);
      c.alignment = {
        horizontal: centrados.includes(i) ? 'center' : 'left',
        vertical: 'middle',
        wrapText: true,
      };
      c.border = this.borde();
    });
    ws.getRow(fila).height = 26;
  }

  private filaTotal(
    ws: ExcelJS.Worksheet,
    fila: number,
    etiqueta: string,
    ultimaData: number,
    columnas: number,
    sumas: Array<{ col: string; valor: number; formato: string }>,
  ): void {
    for (let c = 1; c <= columnas; c++) {
      const cell = ws.getCell(fila, c);
      cell.fill = this.fill(TOTAL);
      cell.font = this.font(10, true, TEXTO);
      cell.border = this.borde();
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    }
    ws.getCell(`A${fila}`).value = etiqueta;
    ws.getCell(`A${fila}`).alignment = {
      vertical: 'middle',
      horizontal: 'left',
    };

    for (const s of sumas) {
      const c = ws.getCell(`${s.col}${fila}`);
      c.value = {
        formula: `SUM(${s.col}8:${s.col}${ultimaData})`,
        result: s.valor,
      };
      c.numFmt = s.formato;
    }
  }

  private pagina(ws: ExcelJS.Worksheet, titulos: string): void {
    ws.pageSetup = {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: titulos,
    };
  }

  private lado(): Partial<ExcelJS.Border> {
    return { style: 'thin', color: { argb: BORDE_COLOR } };
  }

  private borde(): Partial<ExcelJS.Borders> {
    const lado = this.lado();
    return { top: lado, left: lado, bottom: lado, right: lado };
  }

  private fill(argb: string): ExcelJS.Fill {
    return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
  }

  private font(
    size: number,
    bold = false,
    color = TEXTO,
    italic = false,
  ): Partial<ExcelJS.Font> {
    return { name: 'Calibri', size, bold, italic, color: { argb: color } };
  }

  /* ==================== Helpers ==================== */

  private rango(filtros: ModeloFiltros): { desde: string; hasta: string } {
    const desde = String(filtros.fecini || '').slice(0, 10);
    const hasta = String(filtros.fecfin || '').slice(0, 10);
    const valida = /^\d{4}-\d{2}-\d{2}$/;
    if (!valida.test(desde) || !valida.test(hasta)) {
      throw new BadRequestException('Indique un rango de fechas válido');
    }
    if (desde > hasta) {
      throw new BadRequestException(
        'La fecha desde no puede ser mayor que la fecha hasta',
      );
    }
    return { desde, hasta };
  }

  private tarifa(valor: number | undefined, defecto: number): number {
    const n = Number(valor);
    if (!Number.isFinite(n) || n < 0) return defecto;
    return this.redondear(n);
  }

  private redondear(n: number): number {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  private fecha(valor: any): string {
    if (!valor) return '';
    if (valor instanceof Date) {
      return `${String(valor.getDate()).padStart(2, '0')}/${String(
        valor.getMonth() + 1,
      ).padStart(2, '0')}/${valor.getFullYear()}`;
    }
    const s = String(valor).slice(0, 10);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(valor);
  }

  private mes(fecha: string): string {
    const d = new Date(`${fecha}T00:00:00`);
    if (Number.isNaN(d.getTime())) return '';
    const m = d.toLocaleDateString('es-VE', { month: 'long' });
    return m.charAt(0).toUpperCase() + m.slice(1);
  }

  private claveNota(texto?: string): string {
    return String(texto || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase();
  }

  private esConsultoria(tipo?: string): boolean {
    return String(tipo || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .includes('consultoria');
  }

  private listaUnica(valores: Array<string | undefined>): string {
    const lista = [
      ...new Set(
        valores.map((v) => String(v || '').trim()).filter((v) => !!v),
      ),
    ].sort((a, b) => a.localeCompare(b, 'es'));
    if (!lista.length) return '—';
    if (lista.length === 1) return lista[0];
    return 'Varios';
  }

  private nombreArchivo(data: ResumenModelo, extension: string): string {
    const usuario =
      data.empleados && data.empleados !== '—' && data.empleados !== 'Varios'
        ? `_${this.sanear(data.empleados)}`
        : data.empleados === 'Varios'
          ? '_Varios'
          : '';
    return `resumen-horas_${this.isoParaArchivo(data.desde)}_${this.isoParaArchivo(
      data.hasta,
    )}${usuario}.${extension}`;
  }

  private isoParaArchivo(fecha: string): string {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fecha);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : fecha.replace(/\//g, '-');
  }

  private sanear(valor: string): string {
    return String(valor)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 40);
  }
}
