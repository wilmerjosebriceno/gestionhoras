import { Component, OnInit } from '@angular/core';
import { forkJoin } from 'rxjs';
import { SghService } from '../services/sgh.service';
import { AuthService } from '../../core/services/auth.service';
import { SwalService } from '../../core/services/swal.service';
import { abrirPdf } from '../../core/utils/pdf.util';
import { descargarCsv } from '../../core/utils/csv.util';
import { descargarBlob } from '../../core/utils/descarga.util';
import { TipoActividad, Proceso, Cliente, UsuarioSgh } from '../models/sgh.models';

export interface FilaReporte {
  idActivity: number;
  numdoc: string;
  name?: string;
  nameType?: string;
  nameProcess?: string;
  nameUser?: string;
  dateDocument?: string;
  situation?: string;
  detalleNota?: string;
  note?: string;
  hours?: number;
  mantis?: string;
  status?: number;
  adjuntosCount?: number;
}

@Component({
  selector: 'app-reportes',
  standalone: false,
  templateUrl: './reportes.component.html',
})
export class ReportesComponent implements OnInit {
  tipos: TipoActividad[] = [];
  procesos: Proceso[] = [];
  clientes: Cliente[] = [];
  usuarios: UsuarioSgh[] = [];
  esAdminReportes = false;
  miIdUser?: number;

  fecini = '';
  fecfin = '';
  idType?: number;
  idProcess?: number;
  idClient?: number;
  idUser?: number;
  /** Modalidad: 1 = online · 0 = presencial · undefined = todas */
  online?: number;

  loading = false;
  filas: FilaReporte[] = [];
  consultado = false;

  constructor(
    private readonly service: SghService,
    private readonly auth: AuthService,
    private readonly swal: SwalService,
  ) {}

  ngOnInit(): void {
    this.hoy();
    this.cargarCatalogos();
  }

  hoy(): void {
    const d = new Date();
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    this.fecini = iso;
    this.fecfin = iso;
  }

  private cargarCatalogos(): void {
    forkJoin({
      tipos: this.service.listTipos(1),
      procesos: this.service.listProcesos(1),
      clientes: this.service.listClientes(1),
      usuarios: this.service.listUsuariosSgh(1),
    }).subscribe((c) => {
      this.tipos = c.tipos;
      this.procesos = c.procesos;
      this.clientes = c.clientes;
      this.usuarios = c.usuarios;
      this.aplicarReglaDeRol();
    });
  }

  /**
   * Regla de acceso por rol de sgh_users:
   * - rol 'A' (administrador): puede ver los reportes de TODOS los usuarios,
   *   mostrando el select "Consultor" completo.
   * - Cualquier otro rol (o sin perfil sgh): ve SOLO sus propios datos;
   *   se oculta el select y se fuerza su id_user.
   */
  private aplicarReglaDeRol(): void {
    const login = this.auth.currentUser?.login;
    if (!login) return;
    const perfil = this.usuarios.find(
      (u) => u.login.toLowerCase() === login.toLowerCase(),
    );
    this.esAdminReportes = perfil?.rol === 'A';
    if (this.esAdminReportes) return;

    // No administrador: forzar su propio id_user (si tiene perfil) y ocultar select
    this.miIdUser = perfil?.idUser;
    if (this.miIdUser) {
      this.idUser = this.miIdUser;
    } else {
      this.idUser = undefined;
    }
  }

  limpiar(): void {
    this.fecini = '';
    this.fecfin = '';
    this.idType = undefined;
    this.idProcess = undefined;
    this.idClient = undefined;
    if (this.esAdminReportes) {
      this.idUser = undefined;
    } else {
      this.idUser = this.miIdUser;
    }
    this.online = undefined;
    this.filas = [];
    this.consultado = false;
  }

  generar(): void {
    if (!this.fecini || !this.fecfin) {
      this.swal.advertencia('Rango de fechas', 'Indique la fecha Desde y Hasta.');
      return;
    }
    if (this.fecini > this.fecfin) {
      this.swal.advertencia('Rango de fechas', 'La fecha Desde no puede ser mayor a Hasta.');
      return;
    }

    this.loading = true;
    this.consultado = false;
    this.service
      .reporteActividades({
        fecini: this.fecini,
        fecfin: this.fecfin,
        idType: this.idType,
        idProcess: this.idProcess,
        idClient: this.idClient,
        online: this.online,
        idUser: this.esAdminReportes ? this.idUser : this.miIdUser,
      })
      .subscribe({
        next: (d) => {
          this.filas = (d as unknown) as FilaReporte[];
          this.consultado = true;
          this.loading = false;
        },
        error: (err) => {
          this.loading = false;
          const msg = err?.error?.message;
          this.swal.error('Error al generar el reporte', Array.isArray(msg) ? msg.join(' · ') : (msg || 'No se pudo generar el reporte'));
        },
      });
  }

  totalHoras(): number {
    return this.filas.reduce((acc, f) => acc + Number(f.hours || 0), 0);
  }

  /** Actividades distintas con adjuntos (el reporte trae una fila por detalle). */
  get actividadesConAdjuntos(): number {
    return new Set(
      this.filas
        .filter((f) => Number(f.adjuntosCount) > 0)
        .map((f) => f.idActivity),
    ).size;
  }

  /** Total de adjuntos, sin duplicar actividades repetidas por detalle. */
  get totalAdjuntos(): number {
    const porActividad = new Map<number, number>();
    for (const f of this.filas) {
      const n = Number(f.adjuntosCount) || 0;
      const previo = porActividad.get(f.idActivity) ?? 0;
      if (n > previo) porActividad.set(f.idActivity, n);
    }
    return [...porActividad.values()].reduce((a, b) => a + b, 0);
  }

  /** ZIP consolidado con los adjuntos de las actividades del reporte. */
  descargarAdjuntosReporte(): void {
    if (!this.fecini || !this.fecfin) {
      this.swal.advertencia('Rango de fechas', 'Indique la fecha Desde y Hasta.');
      return;
    }
    if (this.consultado && !this.totalAdjuntos) {
      this.swal.advertencia(
        'Sin adjuntos',
        'Las actividades del reporte no tienen documentos adjuntos.',
      );
      return;
    }

    this.swal.cargando('Preparando ZIP de adjuntos...');
    this.service
      .descargarAdjuntosReporte({
        fecini: this.fecini,
        fecfin: this.fecfin,
        idType: this.idType,
        idProcess: this.idProcess,
        idClient: this.idClient,
        online: this.online,
        idUser: this.esAdminReportes ? this.idUser : this.miIdUser,
      })
      .subscribe({
        next: (blob) => {
          this.swal.cerrar();
          descargarBlob(blob, `adjuntos-reporte-${this.fecini}_${this.fecfin}.zip`);
        },
        error: () => {
          this.swal.cerrar();
          this.swal.error(
            'Error al descargar',
            'No se pudo generar el ZIP de adjuntos del reporte.',
          );
        },
      });
  }

  /** ZIP de una sola actividad, igual que en Actividades/Horas. */
  descargarAdjuntosFila(f: FilaReporte): void {
    if (!f.adjuntosCount) return;
    this.swal.cargando(`Preparando ZIP (${f.adjuntosCount} adjunto(s))...`);
    this.service.descargarAdjuntosZip(f.idActivity).subscribe({
      next: (blob) => {
        this.swal.cerrar();
        descargarBlob(blob, `actividad-${f.numdoc}-adjuntos.zip`);
      },
      error: () => {
        this.swal.cerrar();
        this.swal.error('Error al descargar', 'No se pudo generar el ZIP de adjuntos');
      },
    });
  }

  // Exportación con el modelo de horas (PDF resumen / Excel 3 hojas)
  modeloVisible = false;
  tarifaInterna = 6;
  tarifaConsultoria = 30;
  generandoModelo: 'pdf' | 'xlsx' | null = null;

  abrirModelo(): void {
    if (!this.fecini || !this.fecfin) {
      this.swal.advertencia('Rango de fechas', 'Indique la fecha Desde y Hasta.');
      return;
    }
    this.modeloVisible = true;
  }

  cerrarModelo(): void {
    if (!this.generandoModelo) this.modeloVisible = false;
  }

  exportarModelo(formato: 'pdf' | 'xlsx'): void {
    if (!this.fecini || !this.fecfin) {
      this.swal.advertencia('Rango de fechas', 'Indique la fecha Desde y Hasta.');
      return;
    }
    const interna = Number(this.tarifaInterna);
    const consultoria = Number(this.tarifaConsultoria);
    if (
      !Number.isFinite(interna) ||
      interna < 0 ||
      !Number.isFinite(consultoria) ||
      consultoria < 0
    ) {
      this.swal.advertencia(
        'Tarifas',
        'Indique tarifas válidas (mayores o iguales a 0).',
      );
      return;
    }

    this.generandoModelo = formato;
    this.swal.cargando(
      formato === 'pdf' ? 'Generando PDF modelo...' : 'Generando Excel modelo...',
    );

    const params = {
      fecini: this.fecini,
      fecfin: this.fecfin,
      idType: this.idType,
      idProcess: this.idProcess,
      idClient: this.idClient,
      online: this.online,
      idUser: this.esAdminReportes ? this.idUser : this.miIdUser,
      tarifaInterna: interna,
      tarifaConsultoria: consultoria,
    };

    const peticion =
      formato === 'pdf'
        ? this.service.modeloPdf(params)
        : this.service.modeloExcel(params);

    peticion.subscribe({
      next: (blob) => {
        this.swal.cerrar();
        this.generandoModelo = null;
        this.modeloVisible = false;
        descargarBlob(blob, this.nombreModelo(formato));
      },
      error: () => {
        this.swal.cerrar();
        this.generandoModelo = null;
        this.swal.error('Error al generar', 'No se pudo generar el reporte modelo.');
      },
    });
  }

  private nombreModelo(extension: 'pdf' | 'xlsx'): string {
    const usuarios = [
      ...new Set(
        this.filas
          .map((f) => String(f.nameUser || '').trim())
          .filter((u) => !!u),
      ),
    ];
    const sufijo =
      usuarios.length === 1
        ? `_${usuarios[0]
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^A-Za-z0-9]/g, '')}`
        : usuarios.length > 1
          ? '_Varios'
          : '';
    return `resumen-horas_${this.fecini}_${this.fecfin}${sufijo}.${extension}`;
  }

  exportarPdf(): void {
    if (!this.fecini || !this.fecfin) {
      this.swal.advertencia('Rango de fechas', 'Indique la fecha Desde y Hasta.');
      return;
    }
    this.swal.cargando('Generando PDF...');
    this.service
      .pdfReporte({
        fecini: this.fecini,
        fecfin: this.fecfin,
        idType: this.idType,
        idProcess: this.idProcess,
        idClient: this.idClient,
        online: this.online,
        idUser: this.esAdminReportes ? this.idUser : this.miIdUser,
      })
      .subscribe({
        next: (blob) => {
          this.swal.cerrar();
          abrirPdf(blob, 'reporte-actividades.pdf');
        },
        error: () => {
          this.swal.cerrar();
          this.swal.error('Error al generar el PDF', 'No se pudo generar el reporte PDF');
        },
      });
  }

  exportarExcel(): void {
    if (!this.filas.length) {
      this.swal.advertencia('Exportar Excel', 'No hay datos para exportar.');
      return;
    }
    const filas = this.filas.map((f) => [
      f.numdoc ?? '',
      f.name ?? '',
      f.nameType ?? '',
      f.nameProcess ?? '',
      f.nameUser ?? '',
      f.dateDocument ?? '',
      f.situation ?? '',
      f.mantis ?? '',
      f.detalleNota || f.note || '',
      f.hours ?? 0,
    ]);
    descargarCsv(
      `reporte-actividades_${this.fecini}_${this.fecfin}.csv`,
      [
        'Documento',
        'Cliente',
        'Tipo',
        'Modulo/Proceso',
        'Consultor',
        'Fecha',
        'Situación',
        'Mantis',
        'Nota',
        'Horas',
      ],
      filas,
    );
  }
}
