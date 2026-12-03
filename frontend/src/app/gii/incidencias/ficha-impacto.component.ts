import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { SwalService } from '../../core/services/swal.service';
import {
  GiiChecklistBody,
  GiiEvento,
  GiiFichaTicket,
  GiiImpacto,
  GiiModulo,
  GiiProceso,
  GiiService,
} from '../services/gii.service';

@Component({
  selector: 'app-gii-ficha-impacto',
  standalone: false,
  templateUrl: './ficha-impacto.component.html',
})
export class FichaImpactoComponent implements OnInit {
  id = 0;
  cargando = false;
  generando = false;
  guardandoId: number | null = null;

  ficha: GiiFichaTicket | null = null;

  objetivo = 'SIGESP-ERP-V3';
  modulos: GiiModulo[] = [];
  modulo = '';
  procesos: GiiProceso[] = [];
  proceso = '';
  eventos: GiiEvento[] = [];
  evento = '';
  profundidad = 2;

  readonly estados = ['pendiente', 'probado', 'descartado', 'no_aplica'];

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly gii: GiiService,
    private readonly swal: SwalService,
  ) {}

  ngOnInit(): void {
    this.id = Number(this.route.snapshot.paramMap.get('id'));
    this.cargar();
    this.cargarModulos();
  }

  cargar(): void {
    this.cargando = true;
    this.gii.fichaTicket(this.id).subscribe({
      next: (f) => {
        this.ficha = f;
        this.cargando = false;
        if (!this.modulo && f.ticket.modulo_codigo) {
          this.modulo = f.ticket.modulo_codigo;
          this.onModuloChange();
        }
      },
      error: (e) => {
        this.cargando = false;
        this.error('Error al cargar la ficha', e);
      },
    });
  }

  private cargarModulos(): void {
    this.gii.objetivos().subscribe({
      next: (lista) => {
        this.objetivo =
          lista.find((o) => o.codigo === 'SIGESP-ERP-V3')?.codigo ??
          lista[0]?.codigo ??
          '';
        this.gii.modulos(this.objetivo).subscribe({
          next: (m) => (this.modulos = m),
          error: (e) => this.error('Error al cargar los módulos', e),
        });
      },
      error: (e) => this.error('Error al cargar los objetivos', e),
    });
  }

  onModuloChange(): void {
    this.proceso = '';
    this.evento = '';
    this.procesos = [];
    this.eventos = [];
    if (!this.modulo) return;

    this.gii.procesos(this.modulo).subscribe({
      next: (p) => (this.procesos = p),
      error: (e) => this.error('Error al cargar los procesos', e),
    });
  }

  onProcesoChange(): void {
    this.evento = '';
    this.eventos = [];
    if (!this.proceso) return;

    const filtro = this.proceso.startsWith('CLA:')
      ? { clase: this.proceso.slice(4) }
      : { proceso: this.proceso };

    this.gii.eventos(filtro).subscribe({
      next: (lista) =>
        (this.eventos = lista.filter((e) => e.escrituras > 0 || e.llamadas > 0)),
      error: (e) => this.error('Error al cargar los eventos', e),
    });
  }

  generar(): void {
    if (!this.modulo) {
      this.swal.advertencia('Seleccione un módulo', 'Indique qué módulo o proceso cambió.');
      return;
    }

    const body: GiiChecklistBody = { profundidad: this.profundidad };
    if (this.evento) body.evento = this.evento;
    else if (this.proceso) {
      if (this.proceso.startsWith('CLA:')) body.clase = this.proceso.slice(4);
      else body.proceso = this.proceso;
    } else {
      body.modulo = this.modulo;
    }

    this.generando = true;
    this.gii.generarChecklistTicket(this.id, body).subscribe({
      next: (r) => {
        this.generando = false;
        this.swal.exito(
          'Checklist generado',
          `${r.generados} módulo(s) agregados. Los existentes se conservan.`,
        );
        this.cargar();
      },
      error: (e) => {
        this.generando = false;
        this.error('No se pudo generar el checklist', e);
      },
    });
  }

  guardar(imp: GiiImpacto): void {
    const justificacion = (imp.justificacion ?? '').trim();
    if (imp.estado === 'descartado' && justificacion.length < 15) {
      this.swal.advertencia(
        'Justificación requerida',
        'Para descartar un módulo escriba al menos 15 caracteres explicando por qué.',
      );
      return;
    }

    this.guardandoId = imp.id;
    this.gii
      .actualizarImpacto(imp.id, { estado: imp.estado, justificacion })
      .subscribe({
        next: () => {
          this.guardandoId = null;
          this.swal.exito('Impacto actualizado');
          this.cargar();
        },
        error: (e) => {
          this.guardandoId = null;
          this.error('No se pudo actualizar el impacto', e);
        },
      });
  }

  volver(): void {
    this.router.navigate(['/gii/incidencias']);
  }

  get total(): number {
    return this.ficha?.impactos.length ?? 0;
  }

  get pendientes(): number {
    return (this.ficha?.impactos ?? []).filter((i) => i.estado === 'pendiente').length;
  }

  get probados(): number {
    return (this.ficha?.impactos ?? []).filter((i) => i.estado === 'probado').length;
  }

  get pct(): number {
    if (!this.total) return 0;
    const cerrados = (this.ficha?.impactos ?? []).filter((i) =>
      ['probado', 'descartado', 'no_aplica'].includes(i.estado),
    ).length;
    return Math.round((100 * cerrados) / this.total);
  }

  claseEstado(estado: string): string {
    if (estado === 'probado') return 'bg-emerald-50 text-emerald-700';
    if (estado === 'descartado') return 'bg-slate-100 text-slate-600';
    if (estado === 'no_aplica') return 'bg-blue-50 text-blue-700';
    return 'bg-amber-50 text-amber-700';
  }

  private error(titulo: string, e: any): void {
    const msg = e?.error?.message || e?.message;
    this.swal.error(
      titulo,
      Array.isArray(msg) ? msg.join('. ') : msg || 'Intente nuevamente.',
    );
  }
}
