import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { GcdCambio, GcdModulo, GcdProceso, GcdPersona, GcdVersion, GcdService } from '../services/gcd.service';
import { SwalService } from '../../core/services/swal.service';
import {
  ETIQUETA_ESTADO,
  CLASE_ESTADO,
  ETIQUETA_TIPO,
  CLASE_TIPO,
  ETIQUETA_PRIORIDAD,
  accionesPorEstado,
  AccionTransicion,
} from '../gcd-labels';

const TIPOS = ['nuevo', 'mejora', 'bugfix'];
const PRIORIDADES = ['baja', 'media', 'alta'];

@Component({
  selector: 'app-gcd-cambio-detalle',
  standalone: false,
  templateUrl: './cambio-detalle.component.html',
})
export class CambioDetalleComponent implements OnInit {
  id = 0;
  cambio: GcdCambio | null = null;
  cargando = false;
  tab = 'info';

  tipos = TIPOS;
  prioridades = PRIORIDADES;

  modulos: GcdModulo[] = [];
  procesos: GcdProceso[] = [];
  personas: GcdPersona[] = [];
  versiones: GcdVersion[] = [];

  form: any = {};
  guardandoInfo = false;

  doc: any = { titulo: '', contenido: '' };
  docPublicar = false;
  guardandoDoc = false;

  mantis: any = null;
  cargandoMantis = false;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly gcd: GcdService,
    private readonly swal: SwalService,
  ) {}

  ngOnInit(): void {
    this.id = Number(this.route.snapshot.paramMap.get('id'));
    this.cargar();
    this.gcd.catalogos().subscribe({
      next: (c) => {
        this.modulos = c.modulos;
        this.procesos = c.procesos;
        this.personas = c.personas;
        this.versiones = c.versiones;
      },
      error: () => {},
    });
  }

  cargar(): void {
    this.cargando = true;
    this.gcd.obtenerCambio(this.id).subscribe({
      next: (c) => {
        this.cambio = c;
        this.cargando = false;
        this.form = {
          idVersion: c.id_version ?? null,
          idModulo: c.id_modulo ?? null,
          idProceso: c.id_proceso ?? null,
          tipo: c.tipo,
          titulo: c.titulo,
          descripcion: c.descripcion ?? '',
          objetivo: c.objetivo ?? '',
          condicionesPrevias: c.condiciones_previas ?? '',
          condicionesPosteriores: c.condiciones_posteriores ?? '',
          prioridad: c.prioridad ?? 'media',
          idDesarrollador: c.id_desarrollador ?? null,
          casoMantis: c.caso_mantis ?? '',
        };
        const doc = c.documentacion && c.documentacion.length ? c.documentacion[0] : null;
        this.doc = doc ? { titulo: doc.titulo ?? '', contenido: doc.contenido ?? '' } : { titulo: c.titulo, contenido: '' };
      },
      error: (e) => {
        this.cargando = false;
        this.swal.error('Error al cargar el cambio', this.msg(e));
      },
    });
  }

  acciones(): AccionTransicion[] {
    return this.cambio ? accionesPorEstado(this.cambio.estado) : [];
  }

  ejecutar(acc: AccionTransicion): void {
    if (acc.accion === 'rechazar_tester' || acc.accion === 'rechazar_gerencia') {
      this.swal
        .confirmarConTexto({
          titulo: acc.label,
          textoPrincipal: 'Rechazar',
          textoSecundario: undefined,
          textoCancelar: 'Cancelar',
          icono: 'warning',
        })
        .then((r) => {
          if (r.accion === 'principal') this.transicionar(acc.accion, r.texto);
        });
      return;
    }
    this.swal
      .confirmar({ titulo: acc.label, texto: '¿Confirmar la transición de estado?', textoConfirmar: 'Sí, continuar' })
      .then((ok) => {
        if (ok) this.transicionar(acc.accion, undefined);
      });
  }

  private transicionar(accion: string, comentario?: string): void {
    this.gcd.transicionar(this.id, accion, comentario).subscribe({
      next: (c) => {
        this.cambio = c;
        this.swal.exito('Estado actualizado', this.etiquetaEstado(c.estado));
        this.cargar();
      },
      error: (e) => this.swal.error('No se pudo transicionar', this.msg(e)),
    });
  }

  guardarInfo(): void {
    if (!this.form.titulo?.trim()) {
      this.swal.advertencia('Campo requerido', 'El título es obligatorio.');
      return;
    }
    const payload: any = {
      titulo: this.form.titulo.trim(),
      tipo: this.form.tipo,
      prioridad: this.form.prioridad,
      descripcion: this.form.descripcion?.trim() || null,
      objetivo: this.form.objetivo?.trim() || null,
      condicionesPrevias: this.form.condicionesPrevias?.trim() || null,
      condicionesPosteriores: this.form.condicionesPosteriores?.trim() || null,
      casoMantis: this.form.casoMantis?.trim() || null,
      idVersion: this.form.idVersion ? Number(this.form.idVersion) : null,
      idModulo: this.form.idModulo ? Number(this.form.idModulo) : null,
      idProceso: this.form.idProceso ? Number(this.form.idProceso) : null,
      idDesarrollador: this.form.idDesarrollador ? Number(this.form.idDesarrollador) : null,
    };
    this.guardandoInfo = true;
    this.gcd.actualizarCambio(this.id, payload).subscribe({
      next: (c) => {
        this.cambio = c;
        this.guardandoInfo = false;
        this.swal.exito('Cambio actualizado');
      },
      error: (e) => {
        this.guardandoInfo = false;
        this.swal.error('No se pudo guardar', this.msg(e));
      },
    });
  }

  guardarDoc(): void {
    this.guardandoDoc = true;
    this.gcd
      .guardarDocumentacion(this.id, {
        titulo: this.doc.titulo?.trim() || undefined,
        contenido: this.doc.contenido,
        publicar: this.docPublicar,
      })
      .subscribe({
        next: (c) => {
          this.cambio = c;
          this.guardandoDoc = false;
          this.swal.exito(this.docPublicar ? 'Documentación publicada' : 'Documentación guardada');
          this.cargar();
        },
        error: (e) => {
          this.guardandoDoc = false;
          this.swal.error('No se pudo guardar la documentación', this.msg(e));
        },
      });
  }

  publicarDoc(): void {
    this.gcd.publicarDocumentacion(this.id).subscribe({
      next: (c) => {
        this.cambio = c;
        this.swal.exito('Documentación publicada');
        this.cargar();
      },
      error: (e) => this.swal.error('No se pudo publicar', this.msg(e)),
    });
  }

  cargarMantis(): void {
    this.cargandoMantis = true;
    this.gcd.estadoMantis(this.id).subscribe({
      next: (m) => {
        this.mantis = m;
        this.cargandoMantis = false;
      },
      error: (e) => {
        this.cargandoMantis = false;
        this.swal.error('Error consultando Mantis', this.msg(e));
      },
    });
  }

  procesosDelModulo(): GcdProceso[] {
    if (!this.form.idModulo) return [];
    return this.procesos.filter((p) => p.id_modulo === Number(this.form.idModulo));
  }

  docPublicada(): boolean {
    return !!this.cambio?.documentacion?.some((d) => d.estado === 'publicado');
  }

  etiquetaEstado(e: string): string {
    return ETIQUETA_ESTADO[e] || e;
  }
  claseEstado(e: string): string {
    return CLASE_ESTADO[e] || 'bg-gray-100 text-gray-700';
  }
  etiquetaTipo(t: string): string {
    return ETIQUETA_TIPO[t] || t;
  }
  claseTipo(t: string): string {
    return CLASE_TIPO[t] || 'bg-gray-100 text-gray-700';
  }
  etiquetaPrioridad(p: string): string {
    return ETIQUETA_PRIORIDAD[p] || p;
  }

  volver(): void {
    this.router.navigate(['/gcd/cambios']);
  }

  private msg(e: any): string {
    const m = e?.error?.message;
    return Array.isArray(m) ? m.join(' · ') : m || e?.message || 'Error desconocido';
  }
}
