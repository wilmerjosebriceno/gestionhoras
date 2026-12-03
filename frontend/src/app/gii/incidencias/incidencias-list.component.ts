import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { SwalService } from '../../core/services/swal.service';
import { GiiIncidencia, GiiService } from '../services/gii.service';

@Component({
  selector: 'app-gii-incidencias',
  standalone: false,
  templateUrl: './incidencias-list.component.html',
})
export class IncidenciasListComponent implements OnInit {
  cargando = false;
  texto = '';
  incidencias: GiiIncidencia[] = [];

  constructor(
    private readonly gii: GiiService,
    private readonly swal: SwalService,
    private readonly router: Router,
  ) {}

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.gii.incidencias().subscribe({
      next: (lista) => {
        this.incidencias = lista;
        this.cargando = false;
      },
      error: (e) => {
        this.cargando = false;
        this.error('Error al cargar las incidencias', e);
      },
    });
  }

  get filtradas(): GiiIncidencia[] {
    const t = this.texto.trim().toLowerCase();
    if (!t) return this.incidencias;
    return this.incidencias.filter(
      (i) =>
        i.number.toLowerCase().includes(t) ||
        i.title.toLowerCase().includes(t) ||
        (i.client_name ?? '').toLowerCase().includes(t),
    );
  }

  abrir(i: GiiIncidencia): void {
    this.router.navigate(['/gii/incidencias', i.id]);
  }

  claseEstado(estado: string): string {
    const e = (estado ?? '').toLowerCase();
    if (e.includes('cerr') || e.includes('resuelt')) return 'bg-emerald-50 text-emerald-700';
    if (e.includes('pend') || e.includes('abiert')) return 'bg-amber-50 text-amber-700';
    return 'bg-gray-100 text-gray-600';
  }

  private error(titulo: string, e: any): void {
    const msg = e?.error?.message || e?.message;
    this.swal.error(
      titulo,
      Array.isArray(msg) ? msg.join('. ') : msg || 'Intente nuevamente.',
    );
  }
}
