import { Component, OnInit } from '@angular/core';
import { forkJoin, of } from 'rxjs';
import { SwalService } from '../../core/services/swal.service';
import {
  GiiChecklistBody,
  GiiChecklistItem,
  GiiEscenario,
  GiiEvento,
  GiiModulo,
  GiiObjetivo,
  GiiProceso,
  GiiProcesoRelacionado,
  GiiRelacion,
  GiiRelacionesResp,
  GiiResumen,
  GiiService,
} from '../services/gii.service';

interface ModuloRelacionado {
  codigo: string;
  nombre: string;
  relaciones: GiiRelacion[];
  impacto?: GiiChecklistItem;
}

const REL_LABEL: Record<string, string> = {
  origen: 'Origen',
  llama_a: 'Llama a',
  llamado_por: 'Llamado por',
  escribe_tabla: 'Escribe tabla',
  lee_tabla: 'Lee tabla',
  depende_de: 'Depende de',
};

const REL_CLASS: Record<string, string> = {
  origen: 'bg-blue-50 text-blue-700',
  llama_a: 'bg-violet-50 text-violet-700',
  llamado_por: 'bg-cyan-50 text-cyan-700',
  escribe_tabla: 'bg-red-50 text-red-700',
  lee_tabla: 'bg-slate-100 text-slate-600',
  depende_de: 'bg-amber-50 text-amber-700',
};

const ORDEN_PROCESO: Record<string, number> = { directo: 0, invoca: 1, invocado: 2 };

@Component({
  selector: 'app-gii-consulta-impacto',
  standalone: false,
  templateUrl: './consulta-impacto.component.html',
})
export class ConsultaImpactoComponent implements OnInit {
  cargando = false;
  generando = false;

  objetivos: GiiObjetivo[] = [];
  objetivo = '';
  resumen: GiiResumen | null = null;

  modulos: GiiModulo[] = [];
  modulo = '';
  proceso = '';
  evento = '';
  profundidad = 2;

  procesos: GiiProceso[] = [];
  eventos: GiiEvento[] = [];

  generado = false;
  ruta = '';
  checklist: GiiChecklistItem[] = [];
  relaciones: GiiRelacion[] = [];
  procesosRel: GiiProcesoRelacionado[] = [];
  soloImpacto = false;

  verEscenarios = false;
  escenarioTitulo = '';
  escenarios: GiiEscenario[] = [];

  constructor(
    private readonly gii: GiiService,
    private readonly swal: SwalService,
  ) {}

  ngOnInit(): void {
    this.cargarObjetivos();
  }

  private cargarObjetivos(): void {
    this.gii.objetivos().subscribe({
      next: (lista) => {
        this.objetivos = lista;
        this.objetivo =
          lista.find((o) => o.codigo === 'SIGESP-ERP-V3')?.codigo ??
          lista[0]?.codigo ??
          '';
        this.cargarBase();
      },
      error: (e) => this.error('Error al cargar los objetivos', e),
    });
  }

  /** Resumen del grafo y catalogo de modulos del objetivo. */
  cargarBase(): void {
    this.cargando = true;
    this.resetResultado();
    this.modulo = '';
    this.proceso = '';
    this.evento = '';
    this.procesos = [];
    this.eventos = [];

    forkJoin([
      this.gii.resumen(this.objetivo),
      this.gii.modulos(this.objetivo),
    ]).subscribe({
      next: ([resumen, modulos]) => {
        this.resumen = resumen;
        this.modulos = modulos;
        this.cargando = false;
      },
      error: (e) => {
        this.cargando = false;
        this.error('Error al cargar el grafo', e);
      },
    });
  }

  onModuloChange(): void {
    this.proceso = '';
    this.evento = '';
    this.procesos = [];
    this.eventos = [];
    this.resetResultado();

    if (!this.modulo) return;

    this.cargando = true;
    this.gii.procesos(this.modulo).subscribe({
      next: (lista) => {
        this.procesos = lista;
        this.cargando = false;
      },
      error: (e) => {
        this.cargando = false;
        this.error('Error al cargar los procesos', e);
      },
    });
  }

  onProcesoChange(): void {
    this.evento = '';
    this.eventos = [];
    this.resetResultado();

    if (!this.proceso) return;

    this.cargando = true;
    const filtro = this.proceso.startsWith('CLA:')
      ? { clase: this.proceso.slice(4) }
      : { proceso: this.proceso };

    this.gii.eventos(filtro).subscribe({
      next: (lista) => {
        this.eventos = lista.filter(
          (e) => e.escrituras > 0 || e.llamadas > 0,
        );
        this.cargando = false;
      },
      error: (e) => {
        this.cargando = false;
        this.error('Error al cargar los eventos', e);
      },
    });
  }

  generar(): void {
    if (!this.modulo) return;

    const body: GiiChecklistBody = { profundidad: this.profundidad };
    let relFiltro: { evento?: string; proceso?: string; clase?: string } | null =
      null;

    if (this.evento) {
      body.evento = this.evento;
      relFiltro = { evento: this.evento };
    } else if (this.proceso) {
      if (this.proceso.startsWith('CLA:')) {
        body.clase = this.proceso.slice(4);
        relFiltro = { clase: body.clase };
      } else {
        body.proceso = this.proceso;
        relFiltro = { proceso: this.proceso };
      }
    } else {
      body.modulo = this.modulo;
    }

    this.generando = true;
    this.verEscenarios = false;
    this.escenarios = [];

    forkJoin([
      this.gii.checklist(body),
      relFiltro ? this.gii.relaciones(relFiltro) : of<GiiRelacionesResp | null>(null),
    ]).subscribe({
      next: ([res, rel]) => {
        this.generando = false;
        this.generado = true;
        this.checklist = res.checklist;
        this.relaciones = rel?.relaciones ?? [];
        this.procesosRel = rel?.procesos ?? [];
        this.ruta = this.textoRuta();
      },
      error: (e) => {
        this.generando = false;
        this.error('Error al generar el checklist', e);
      },
    });
  }

  private textoRuta(): string {
    const m = this.modulos.find((x) => x.codigo === this.modulo);
    const p = this.procesos.find((x) => x.codigo === this.proceso);
    const e = this.eventos.find((x) => x.codigo === this.evento);
    const partes = [m?.nombre ?? this.modulo];
    if (p) partes.push(p.nombre);
    if (e) partes.push(`${e.metodo} · ${e.clase}`);
    return partes.join(' › ');
  }

  verEscenariosDe(codigo: string, nombre: string): void {
    this.escenarioTitulo = nombre;
    this.gii.escenarios(codigo, 30).subscribe({
      next: (lista) => {
        this.escenarios = lista;
        this.verEscenarios = true;
      },
      error: (e) => this.error('Error al cargar los escenarios', e),
    });
  }

  get kpiDirectos(): number {
    return this.checklist.filter((f) => Number(f.profundidad) === 1).length;
  }

  get kpiPropagados(): number {
    return this.checklist.length - this.kpiDirectos;
  }

  get kpiEscenarios(): number {
    return this.checklist.reduce((a, f) => a + Number(f.escenarios || 0), 0);
  }

  get impactoPorModulo(): Map<string, GiiChecklistItem> {
    return new Map(this.checklist.map((f) => [f.modulo_codigo, f]));
  }

  get modulosRelacionados(): ModuloRelacionado[] {
    const impacto = this.impactoPorModulo;
    const mapa = new Map<string, ModuloRelacionado>();

    for (const r of this.relaciones) {
      if (!mapa.has(r.modulo_codigo)) {
        mapa.set(r.modulo_codigo, {
          codigo: r.modulo_codigo,
          nombre: r.modulo,
          relaciones: [],
        });
      }
      mapa.get(r.modulo_codigo)!.relaciones.push(r);
    }

    let lista = [...mapa.values()].map((m) => ({
      ...m,
      impacto: impacto.get(m.codigo),
    }));

    lista.sort((a, b) => {
      const ia = a.impacto ? 0 : 1;
      const ib = b.impacto ? 0 : 1;
      if (ia !== ib) return ia - ib;
      return a.nombre.localeCompare(b.nombre);
    });

    if (this.soloImpacto) lista = lista.filter((m) => !!m.impacto);
    return lista;
  }

  get procesosRelacionados(): GiiProcesoRelacionado[] {
    return [...this.procesosRel].sort((a, b) => {
      const oa = ORDEN_PROCESO[(a.relaciones || '').split(', ')[0]] ?? 9;
      const ob = ORDEN_PROCESO[(b.relaciones || '').split(', ')[0]] ?? 9;
      if (oa !== ob) return oa - ob;
      return a.modulo.localeCompare(b.modulo);
    });
  }

  detalleRelacion(r: GiiRelacion): string {
    const items = (r.detalle || '').split(', ');
    const shown = items.slice(0, 3).join(', ');
    return items.length > 3 ? `${shown} (+${items.length - 3})` : shown;
  }

  etiquetaRelacion(r: string): string {
    return REL_LABEL[r] ?? r;
  }

  claseRelacion(r: string): string {
    return REL_CLASS[r] ?? 'bg-slate-100 text-slate-600';
  }

  etiquetaProceso(r: string): string {
    return r === 'directo' ? 'Directo' : r === 'invoca' ? 'Invoca' : 'Invocado';
  }

  claseProceso(r: string): string {
    return r === 'directo'
      ? 'bg-blue-50 text-blue-700'
      : r === 'invoca'
        ? 'bg-violet-50 text-violet-700'
        : 'bg-cyan-50 text-cyan-700';
  }

  prioridad(nivel: number): { texto: string; clase: string } {
    if (Number(nivel) === 1)
      return { texto: 'Alta', clase: 'bg-red-50 text-red-700' };
    if (Number(nivel) === 2)
      return { texto: 'Media', clase: 'bg-amber-50 text-amber-700' };
    return { texto: 'Baja', clase: 'bg-gray-100 text-gray-600' };
  }

  claseRegla(regla: string): string {
    return regla === 'R1'
      ? 'bg-red-50 text-red-700'
      : 'bg-blue-50 text-blue-700';
  }

  copiarCsv(): void {
    const esc = (v: unknown): string => {
      const s = String(v ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lineas = [
      ['Prioridad', 'Modulo', 'Regla', 'Nivel', 'Escenarios'].join(','),
      ...this.checklist.map((f) =>
        [
          this.prioridad(f.profundidad).texto,
          esc(f.modulo),
          f.regla,
          f.profundidad,
          f.escenarios,
        ].join(','),
      ),
    ];

    navigator.clipboard
      .writeText(lineas.join('\r\n'))
      .then(() => this.swal.exito('Checklist copiado en formato CSV'))
      .catch(() =>
        this.swal.advertencia(
          'No se pudo copiar',
          'El navegador bloqueó el portapapeles. Use Imprimir o copie manualmente.',
        ),
      );
  }

  imprimir(): void {
    window.print();
  }

  private resetResultado(): void {
    this.generado = false;
    this.ruta = '';
    this.checklist = [];
    this.relaciones = [];
    this.procesosRel = [];
    this.verEscenarios = false;
    this.escenarios = [];
  }

  private error(titulo: string, e: any): void {
    const msg = e?.error?.message || e?.message;
    this.swal.error(
      titulo,
      Array.isArray(msg) ? msg.join('. ') : msg || 'Intente nuevamente.',
    );
  }
}
