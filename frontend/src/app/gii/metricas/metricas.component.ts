import { Component, OnInit } from '@angular/core';
import { forkJoin } from 'rxjs';
import { SwalService } from '../../core/services/swal.service';
import {
  GiiCobertura,
  GiiImpactosModulo,
  GiiIncidenciasModulo,
  GiiMetricasResumen,
  GiiOmision,
  GiiReincidencia,
  GiiService,
} from '../services/gii.service';

@Component({
  selector: 'app-gii-metricas',
  standalone: false,
  templateUrl: './metricas.component.html',
})
export class MetricasComponent implements OnInit {
  cargando = false;

  resumen: GiiMetricasResumen | null = null;
  cobertura: GiiCobertura[] = [];
  omision: GiiOmision[] = [];
  reincidencia: GiiReincidencia[] = [];
  incidenciasModulo: GiiIncidenciasModulo[] = [];
  impactosModulo: GiiImpactosModulo[] = [];

  constructor(
    private readonly gii: GiiService,
    private readonly swal: SwalService,
  ) {}

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    forkJoin([
      this.gii.metricasResumen(),
      this.gii.cobertura(),
      this.gii.omision(),
      this.gii.reincidencia(),
      this.gii.incidenciasModulo(),
      this.gii.impactosModulo(),
    ]).subscribe({
      next: ([resumen, cobertura, omision, reincidencia, incidencias, impactos]) => {
        this.resumen = resumen;
        this.cobertura = cobertura;
        this.omision = omision;
        this.reincidencia = reincidencia;
        this.incidenciasModulo = incidencias;
        this.impactosModulo = impactos;
        this.cargando = false;
      },
      error: (e) => {
        this.cargando = false;
        const msg = e?.error?.message || e?.message;
        this.swal.error('Error al cargar las métricas', msg || 'Intente nuevamente.');
      },
    });
  }

  claseCobertura(estado: string): string {
    if (estado === 'cubierta') return 'bg-emerald-50 text-emerald-700';
    if (estado === 'baja') return 'bg-amber-50 text-amber-700';
    return 'bg-red-50 text-red-700';
  }

  etiquetaCobertura(estado: string): string {
    if (estado === 'cubierta') return 'Cubierta';
    if (estado === 'baja') return 'Baja';
    return 'Sin cobertura';
  }
}
