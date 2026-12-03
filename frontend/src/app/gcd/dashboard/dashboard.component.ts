import { Component, OnInit } from '@angular/core';
import { GcdService } from '../services/gcd.service';
import { SwalService } from '../../core/services/swal.service';
import {
  ETIQUETA_ESTADO,
  CLASE_ESTADO,
  ETIQUETA_TIPO,
  CLASE_TIPO,
} from '../gcd-labels';

@Component({
  selector: 'app-gcd-dashboard',
  standalone: false,
  templateUrl: './dashboard.component.html',
})
export class GcdDashboardComponent implements OnInit {
  cargando = false;
  data: any = null;

  constructor(private readonly gcd: GcdService, private readonly swal: SwalService) {}

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.gcd.dashboard().subscribe({
      next: (d) => {
        this.data = d;
        this.cargando = false;
      },
      error: (e) => {
        this.cargando = false;
        this.swal.error('Error al cargar el dashboard', this.msg(e));
      },
    });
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

  max(lista: any[]): number {
    return Math.max(1, ...(lista || []).map((x) => Number(x.total) || 0));
  }

  private msg(e: any): string {
    const m = e?.error?.message;
    return Array.isArray(m) ? m.join(' · ') : m || e?.message || 'Error desconocido';
  }
}
