import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { GcdCambio, GcdModulo, GcdProceso, GcdPersona, GcdVersion, GcdService } from '../services/gcd.service';
import { SwalService } from '../../core/services/swal.service';
import {
  ETIQUETA_ESTADO,
  CLASE_ESTADO,
  ETIQUETA_TIPO,
  CLASE_TIPO,
  ETIQUETA_PRIORIDAD,
} from '../gcd-labels';

const ESTADOS = ['borrador', 'en_desarrollo', 'en_pruebas', 'validado_tester', 'validado_gerencia', 'documentado', 'publicado', 'cerrado', 'rechazado'];
const TIPOS = ['nuevo', 'mejora', 'bugfix'];
const PRIORIDADES = ['baja', 'media', 'alta'];

@Component({
  selector: 'app-gcd-cambios-lista',
  standalone: false,
  templateUrl: './cambios-lista.component.html',
})
export class CambiosListaComponent implements OnInit {
  cargando = false;
  cambios: GcdCambio[] = [];
  total = 0;
  page = 1;
  limit = 20;
  totalPaginas = 1;

  search = '';
  estado = '';
  tipo = '';
  idModulo: number | null = null;
  estados = ESTADOS;
  tipos = TIPOS;
  prioridades = PRIORIDADES;

  modulos: GcdModulo[] = [];
  procesos: GcdProceso[] = [];
  personas: GcdPersona[] = [];
  versiones: GcdVersion[] = [];

  mostrarForm = false;
  guardando = false;
  form: any = this.formVacio();

  constructor(private readonly gcd: GcdService, private readonly swal: SwalService, private readonly router: Router) {}

  ngOnInit(): void {
    this.cargar();
    this.cargarCatalogos();
  }

  private formVacio() {
    return {
      idVersion: null,
      idModulo: null,
      idProceso: null,
      tipo: 'mejora',
      titulo: '',
      descripcion: '',
      objetivo: '',
      condicionesPrevias: '',
      condicionesPosteriores: '',
      prioridad: 'media',
      idDesarrollador: null,
      casoMantis: '',
    };
  }

  cargarCatalogos(): void {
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
    this.gcd
      .listarCambios({
        search: this.search,
        estado: this.estado,
        tipo: this.tipo,
        idModulo: this.idModulo || undefined,
        page: this.page,
        limit: this.limit,
      })
      .subscribe({
        next: (res) => {
          this.cambios = res.data;
          this.total = res.total;
          this.totalPaginas = res.totalPaginas;
          this.cargando = false;
        },
        error: (e) => {
          this.cargando = false;
          this.swal.error('Error al cargar cambios', this.msg(e));
        },
      });
  }

  buscar(): void {
    this.page = 1;
    this.cargar();
  }

  nuevo(): void {
    this.form = this.formVacio();
    this.mostrarForm = true;
  }

  cancelar(): void {
    this.mostrarForm = false;
  }

  onModuloCambio(): void {
    this.form.idProceso = null;
  }

  procesosDelModulo(): GcdProceso[] {
    if (!this.form.idModulo) return [];
    return this.procesos.filter((p) => p.id_modulo === Number(this.form.idModulo));
  }

  guardar(): void {
    if (!this.form.titulo?.trim()) {
      this.swal.advertencia('Campo requerido', 'El título es obligatorio.');
      return;
    }
    const payload: any = {
      titulo: this.form.titulo.trim(),
      tipo: this.form.tipo,
      prioridad: this.form.prioridad,
      descripcion: this.form.descripcion?.trim() || undefined,
      objetivo: this.form.objetivo?.trim() || undefined,
      condicionesPrevias: this.form.condicionesPrevias?.trim() || undefined,
      condicionesPosteriores: this.form.condicionesPosteriores?.trim() || undefined,
      casoMantis: this.form.casoMantis?.trim() || undefined,
    };
    if (this.form.idModulo) payload.idModulo = Number(this.form.idModulo);
    if (this.form.idProceso) payload.idProceso = Number(this.form.idProceso);
    if (this.form.idVersion) payload.idVersion = Number(this.form.idVersion);
    if (this.form.idDesarrollador) payload.idDesarrollador = Number(this.form.idDesarrollador);

    this.guardando = true;
    this.gcd.crearCambio(payload).subscribe({
      next: (c) => {
        this.guardando = false;
        this.mostrarForm = false;
        this.swal.exito('Cambio creado', `Se registró ${c.codigo}.`);
        this.router.navigate(['/gcd/cambios', c.id_cambio]);
      },
      error: (e) => {
        this.guardando = false;
        this.swal.error('No se pudo crear', this.msg(e));
      },
    });
  }

  abrir(c: GcdCambio): void {
    this.router.navigate(['/gcd/cambios', c.id_cambio]);
  }

  eliminar(c: GcdCambio, ev: Event): void {
    ev.stopPropagation();
    this.swal
      .confirmar({ titulo: 'Eliminar cambio', texto: `¿Eliminar «${c.codigo} ${c.titulo}»?`, textoConfirmar: 'Sí, eliminar' })
      .then((ok) => {
        if (!ok) return;
        this.gcd.eliminarCambio(c.id_cambio).subscribe({
          next: () => {
            this.swal.exito('Cambio eliminado');
            this.cargar();
          },
          error: (e) => this.swal.error('No se pudo eliminar', this.msg(e)),
        });
      });
  }

  irAPagina(p: number): void {
    if (p < 1 || p > this.totalPaginas) return;
    this.page = p;
    this.cargar();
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

  private msg(e: any): string {
    const m = e?.error?.message;
    return Array.isArray(m) ? m.join(' · ') : m || e?.message || 'Error desconocido';
  }
}
