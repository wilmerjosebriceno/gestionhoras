import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface GiiObjetivo {
  codigo: string;
  nombre: string;
  cliente: string | null;
  version: string | null;
  descripcion: string | null;
  activo: boolean;
}

export interface GiiResumen {
  modulos: number;
  procesos: number;
  clases: number;
  eventos: number;
  eventos_escritura: number;
  relaciones: number;
  escenarios: number;
  incidentes: number;
  impactos: number;
}

export interface GiiModulo {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  stack: string;
  criticidad: 'alta' | 'media' | 'baja';
  activo: boolean;
  procesos: number;
  eventos: number;
  eventos_escritura: number;
  escenarios: number;
}

export interface GiiProceso {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  clases: number;
  eventos: number;
  eventos_escritura: number;
  tipo: 'proceso' | 'clase';
}

export interface GiiEvento {
  codigo: string;
  clase: string;
  metodo: string;
  escrituras: number;
  lecturas: number;
  llamadas: number;
  tablas: string | null;
  origen: 'directo' | 'delegado';
}

export interface GiiChecklistItem {
  modulo_codigo: string;
  modulo: string;
  regla: string;
  profundidad: number;
  escenarios: number;
}

export interface GiiChecklistResp {
  origen: { tipo: string; codigo: string };
  checklist: GiiChecklistItem[];
}

export interface GiiRelacion {
  modulo_codigo: string;
  modulo: string;
  relacion: string;
  detalle: string;
}

export interface GiiProcesoRelacionado {
  codigo: string;
  nombre: string;
  modulo_codigo: string;
  modulo: string;
  relaciones: string;
}

export interface GiiRelacionesResp {
  relaciones: GiiRelacion[];
  procesos: GiiProcesoRelacionado[];
}

export interface GiiEscenario {
  codigo: string;
  titulo: string;
  tipo: string;
  prioridad: number;
}

export interface GiiIncidencia {
  id: number;
  number: string;
  title: string;
  estado: string;
  mantis_issue_id: number | null;
  client_name: string | null;
  created_at: string;
  incidente_id: number | null;
  modulo_codigo: string | null;
  total: number;
  pendientes: number;
  probados: number;
  descartados: number;
  pct_avance: number;
}

export interface GiiTicketFicha extends GiiIncidencia {
  descripcion: string | null;
  requester_name: string | null;
  resumen: string | null;
  artefacto_raiz_tipo: string | null;
  artefacto_raiz_codigo: string | null;
}

export interface GiiImpacto {
  id: number;
  nodo_tipo: string;
  nodo_codigo: string;
  nodo: string;
  regla_codigo: string | null;
  profundidad: number;
  obligatorio: boolean;
  estado: string;
  justificacion: string | null;
  escenarios: number;
}

export interface GiiFichaTicket {
  ticket: GiiTicketFicha;
  impactos: GiiImpacto[];
}

export interface GiiRelacionAdmin {
  id: number;
  origen_tipo: string;
  origen_codigo: string;
  origen_nombre: string | null;
  destino_tipo: string;
  destino_codigo: string;
  destino_nombre: string | null;
  tipo_relacion: string;
  justificacion: string | null;
  fuente: string;
  confianza: string;
  activo: boolean;
  objetivo_codigo: string;
  creado_en: string;
}

export interface GiiRelacionesPagina {
  items: GiiRelacionAdmin[];
  total: number;
  pagina: number;
  limite: number;
}

export interface GiiEstadoObjetivo {
  codigo: string;
  nombre: string;
  version: string | null;
  activo: boolean;
  modulos: number;
  procesos: number;
  eventos: number;
  escrituras: number;
  relaciones: number;
  ultima_relacion: string | null;
}

export interface GiiMetricasResumen {
  modulos: number;
  eventos: number;
  escrituras: number;
  escenarios: number;
  incidentes: number;
  impactos: number;
  pendientes: number;
  probados: number;
  descartados: number;
  omisiones: number;
  reincidentes: number;
  tickets_con_checklist: number;
  tickets: number;
}

export interface GiiCobertura {
  codigo: string;
  nombre: string;
  criticidad: string;
  eventos: number;
  escrituras: number;
  escenarios: number;
  incidentes: number;
  estado: string;
}

export interface GiiOmision {
  mantis_id: string | null;
  resumen: string | null;
  nodo_tipo: string;
  nodo_codigo: string;
  regla_codigo: string | null;
  justificacion: string | null;
}

export interface GiiReincidencia {
  artefacto_raiz_tipo: string | null;
  artefacto_raiz_codigo: string | null;
  incidentes: number;
  cerrados: number;
  primero: string | null;
  ultimo: string | null;
}

export interface GiiIncidenciasModulo {
  modulo_reportado: string | null;
  modulo: string | null;
  incidencias: number;
  promedio_modulos_tocados: number;
  con_multiples_modulos: number;
}

export interface GiiImpactosModulo {
  modulo_codigo: string;
  modulo: string;
  total: number;
  pendientes: number;
  probados: number;
  descartados: number;
}

export interface GiiChecklistBody {
  evento?: string;
  proceso?: string;
  clase?: string;
  modulo?: string;
  profundidad?: number;
}

@Injectable({ providedIn: 'root' })
export class GiiService {
  private readonly api = `${environment.apiUrl}/gii`;

  constructor(private readonly http: HttpClient) {}

  objetivos(): Observable<GiiObjetivo[]> {
    return this.http.get<GiiObjetivo[]>(`${this.api}/objetivos`);
  }

  resumen(objetivo?: string): Observable<GiiResumen> {
    return this.http.get<GiiResumen>(`${this.api}/resumen`, {
      params: this.params({ objetivo }),
    });
  }

  modulos(objetivo?: string, texto?: string): Observable<GiiModulo[]> {
    return this.http.get<GiiModulo[]>(`${this.api}/modulos`, {
      params: this.params({ objetivo, texto }),
    });
  }

  procesos(modulo: string): Observable<GiiProceso[]> {
    return this.http.get<GiiProceso[]>(`${this.api}/procesos`, {
      params: this.params({ modulo }),
    });
  }

  eventos(filtro: { proceso?: string; clase?: string }): Observable<GiiEvento[]> {
    return this.http.get<GiiEvento[]>(`${this.api}/eventos`, {
      params: this.params(filtro),
    });
  }

  checklist(body: GiiChecklistBody): Observable<GiiChecklistResp> {
    return this.http.post<GiiChecklistResp>(`${this.api}/checklist`, body);
  }

  relaciones(filtro: {
    evento?: string;
    proceso?: string;
    clase?: string;
  }): Observable<GiiRelacionesResp> {
    return this.http.get<GiiRelacionesResp>(`${this.api}/relaciones`, {
      params: this.params(filtro),
    });
  }

  escenarios(modulo: string, limite = 30): Observable<GiiEscenario[]> {
    return this.http.get<GiiEscenario[]>(`${this.api}/escenarios`, {
      params: this.params({ modulo, limite: String(limite) }),
    });
  }

  incidencias(texto?: string, limite = 50): Observable<GiiIncidencia[]> {
    return this.http.get<GiiIncidencia[]>(`${this.api}/incidencias`, {
      params: this.params({ texto, limite: String(limite) }),
    });
  }

  fichaTicket(id: number): Observable<GiiFichaTicket> {
    return this.http.get<GiiFichaTicket>(`${this.api}/incidencias/${id}`);
  }

  generarChecklistTicket(
    id: number,
    body: GiiChecklistBody,
  ): Observable<{ incidente_id: number; generados: number; checklist: GiiChecklistItem[] }> {
    return this.http.post<{
      incidente_id: number;
      generados: number;
      checklist: GiiChecklistItem[];
    }>(`${this.api}/incidencias/${id}/checklist`, body);
  }

  actualizarImpacto(
    id: number,
    body: { estado: string; justificacion?: string },
  ): Observable<{ id: number; estado: string; justificacion: string | null }> {
    return this.http.patch<{ id: number; estado: string; justificacion: string | null }>(
      `${this.api}/impactos/${id}`,
      body,
    );
  }

  /* ==================== Fase 3: administracion y metricas ==================== */

  adminEstado(): Observable<GiiEstadoObjetivo[]> {
    return this.http.get<GiiEstadoObjetivo[]>(`${this.api}/admin/estado`);
  }

  adminRelaciones(filtro: {
    tipo_relacion?: string;
    fuente?: string;
    confianza?: string;
    texto?: string;
    pagina?: number;
    limite?: number;
  }): Observable<GiiRelacionesPagina> {
    return this.http.get<GiiRelacionesPagina>(`${this.api}/admin/relaciones`, {
      params: this.params({
        tipo_relacion: filtro.tipo_relacion,
        fuente: filtro.fuente,
        confianza: filtro.confianza,
        texto: filtro.texto,
        pagina: filtro.pagina !== undefined ? String(filtro.pagina) : undefined,
        limite: filtro.limite !== undefined ? String(filtro.limite) : undefined,
      }),
    });
  }

  crearRelacion(body: {
    origen_tipo: string;
    origen_codigo: string;
    destino_tipo: string;
    destino_codigo: string;
    tipo_relacion: string;
    justificacion?: string;
    fuente?: string;
    confianza?: string;
  }): Observable<GiiRelacionAdmin> {
    return this.http.post<GiiRelacionAdmin>(`${this.api}/admin/relaciones`, body);
  }

  actualizarRelacion(
    id: number,
    body: {
      justificacion?: string;
      fuente?: string;
      confianza?: string;
      activo?: boolean;
    },
  ): Observable<GiiRelacionAdmin> {
    return this.http.patch<GiiRelacionAdmin>(
      `${this.api}/admin/relaciones/${id}`,
      body,
    );
  }

  exportarRelaciones(): Observable<{ csv: string; filas: number }> {
    return this.http.get<{ csv: string; filas: number }>(
      `${this.api}/admin/relaciones/export`,
    );
  }

  importarRelaciones(csv: string): Observable<{
    leidas: number;
    insertadas: number;
    actualizadas: number;
    errores: string[];
  }> {
    return this.http.post<{
      leidas: number;
      insertadas: number;
      actualizadas: number;
      errores: string[];
    }>(`${this.api}/admin/relaciones/import`, { csv });
  }

  metricasResumen(objetivo?: string): Observable<GiiMetricasResumen> {
    return this.http.get<GiiMetricasResumen>(`${this.api}/metricas/resumen`, {
      params: this.params({ objetivo }),
    });
  }

  cobertura(objetivo?: string): Observable<GiiCobertura[]> {
    return this.http.get<GiiCobertura[]>(`${this.api}/metricas/cobertura`, {
      params: this.params({ objetivo }),
    });
  }

  omision(): Observable<GiiOmision[]> {
    return this.http.get<GiiOmision[]>(`${this.api}/metricas/omision`);
  }

  reincidencia(): Observable<GiiReincidencia[]> {
    return this.http.get<GiiReincidencia[]>(`${this.api}/metricas/reincidencia`);
  }

  incidenciasModulo(): Observable<GiiIncidenciasModulo[]> {
    return this.http.get<GiiIncidenciasModulo[]>(
      `${this.api}/metricas/incidencias-modulo`,
    );
  }

  impactosModulo(): Observable<GiiImpactosModulo[]> {
    return this.http.get<GiiImpactosModulo[]>(
      `${this.api}/metricas/impactos-modulo`,
    );
  }

  private params(valores: Record<string, string | undefined>): HttpParams {
    let params = new HttpParams();
    for (const [clave, valor] of Object.entries(valores)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        params = params.set(clave, valor);
      }
    }
    return params;
  }
}
