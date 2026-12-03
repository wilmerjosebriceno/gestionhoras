import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface GcdCambio {
  id_cambio: number;
  codigo?: string;
  tipo: string;
  titulo: string;
  estado: string;
  prioridad?: string;
  caso_mantis?: string | null;
  id_version?: number | null;
  id_modulo?: number | null;
  id_proceso?: number | null;
  id_desarrollador?: number | null;
  descripcion?: string | null;
  objetivo?: string | null;
  condiciones_previas?: string | null;
  condiciones_posteriores?: string | null;
  fecha_creacion?: string;
  fecha_cierre?: string | null;
  modulo_nombre?: string | null;
  proceso_nombre?: string | null;
  version_numero?: string | null;
  desarrollador_nombre?: string | null;
  doc_estado?: string | null;
  validaciones?: any[];
  documentacion?: any[];
  bitacora?: any[];
}

export interface GcdModulo {
  id_modulo: number;
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  activo: boolean;
}

export interface GcdProceso {
  id_proceso: number;
  id_modulo: number;
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  modulo_nombre?: string;
  activo: boolean;
}

export interface GcdPersona {
  id_persona: number;
  id_usuario?: string | null;
  nombre: string;
  correo?: string | null;
  cargo?: string | null;
  roles?: number[];
  roles_codigo?: string[];
  activo: boolean;
}

export interface GcdRol {
  id_rol: number;
  codigo: string;
  nombre: string;
  activo: boolean;
}

export interface GcdVersion {
  id_version: number;
  numero: string;
  nombre?: string | null;
  descripcion?: string | null;
  fecha_planificada?: string | null;
  fecha_publicacion?: string | null;
  estado: string;
  cambios?: number;
  cerrados?: number;
}

export interface Paginado<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPaginas: number;
}

@Injectable({ providedIn: 'root' })
export class GcdService {
  private api = `${environment.apiUrl}/gcd`;

  constructor(private readonly http: HttpClient) {}

  /* Catálogos */
  catalogos(): Observable<{
    modulos: GcdModulo[];
    procesos: GcdProceso[];
    personas: GcdPersona[];
    roles: GcdRol[];
    versiones: GcdVersion[];
  }> {
    return this.http.get<any>(`${this.api}/catalogos`);
  }

  /* Módulos */
  listarModulos(): Observable<GcdModulo[]> {
    return this.http.get<GcdModulo[]>(`${this.api}/modulos`);
  }
  crearModulo(p: any): Observable<any> {
    return this.http.post(`${this.api}/modulos`, p);
  }
  actualizarModulo(id: number, p: any): Observable<any> {
    return this.http.patch(`${this.api}/modulos/${id}`, p);
  }
  eliminarModulo(id: number): Observable<any> {
    return this.http.delete(`${this.api}/modulos/${id}`);
  }

  /* Procesos */
  listarProcesos(idModulo?: number): Observable<GcdProceso[]> {
    const params: any = {};
    if (idModulo) params.idModulo = idModulo;
    return this.http.get<GcdProceso[]>(`${this.api}/procesos`, { params });
  }
  crearProceso(p: any): Observable<any> {
    return this.http.post(`${this.api}/procesos`, p);
  }
  actualizarProceso(id: number, p: any): Observable<any> {
    return this.http.patch(`${this.api}/procesos/${id}`, p);
  }
  eliminarProceso(id: number): Observable<any> {
    return this.http.delete(`${this.api}/procesos/${id}`);
  }

  /* Personas */
  listarPersonas(): Observable<GcdPersona[]> {
    return this.http.get<GcdPersona[]>(`${this.api}/personas`);
  }
  crearPersona(p: any): Observable<any> {
    return this.http.post(`${this.api}/personas`, p);
  }
  actualizarPersona(id: number, p: any): Observable<any> {
    return this.http.patch(`${this.api}/personas/${id}`, p);
  }
  eliminarPersona(id: number): Observable<any> {
    return this.http.delete(`${this.api}/personas/${id}`);
  }

  /* Roles */
  listarRoles(): Observable<GcdRol[]> {
    return this.http.get<GcdRol[]>(`${this.api}/roles`);
  }
  crearRol(p: any): Observable<any> {
    return this.http.post(`${this.api}/roles`, p);
  }

  /* Versiones */
  listarVersiones(filtros: any = {}): Observable<GcdVersion[]> {
    const params: any = {};
    if (filtros.estado) params.estado = filtros.estado;
    return this.http.get<GcdVersion[]>(`${this.api}/versiones`, { params });
  }
  obtenerVersion(id: number): Observable<GcdVersion> {
    return this.http.get<GcdVersion>(`${this.api}/versiones/${id}`);
  }
  siguienteNumero(): Observable<{ numero: string }> {
    return this.http.get<{ numero: string }>(`${this.api}/versiones/siguiente-numero`);
  }
  crearVersion(p: any): Observable<any> {
    return this.http.post(`${this.api}/versiones`, p);
  }
  actualizarVersion(id: number, p: any): Observable<any> {
    return this.http.patch(`${this.api}/versiones/${id}`, p);
  }
  eliminarVersion(id: number): Observable<any> {
    return this.http.delete(`${this.api}/versiones/${id}`);
  }
  publicarVersion(id: number): Observable<any> {
    return this.http.post(`${this.api}/versiones/${id}/publicar`, {});
  }
  releaseNotes(id: number): Observable<{ texto: string; version: any; cambios: any[] }> {
    return this.http.get<any>(`${this.api}/versiones/${id}/release-notes`);
  }

  /* Cambios */
  listarCambios(filtros: any = {}): Observable<Paginado<GcdCambio>> {
    const params: any = {};
    if (filtros.search) params.search = filtros.search;
    if (filtros.estado) params.estado = filtros.estado;
    if (filtros.tipo) params.tipo = filtros.tipo;
    if (filtros.idModulo) params.idModulo = filtros.idModulo;
    if (filtros.idVersion) params.idVersion = filtros.idVersion;
    if (filtros.page) params.page = filtros.page;
    if (filtros.limit) params.limit = filtros.limit;
    return this.http.get<Paginado<GcdCambio>>(`${this.api}/cambios`, { params });
  }
  obtenerCambio(id: number): Observable<GcdCambio> {
    return this.http.get<GcdCambio>(`${this.api}/cambios/${id}`);
  }
  crearCambio(p: any): Observable<GcdCambio> {
    return this.http.post<GcdCambio>(`${this.api}/cambios`, p);
  }
  actualizarCambio(id: number, p: any): Observable<GcdCambio> {
    return this.http.patch<GcdCambio>(`${this.api}/cambios/${id}`, p);
  }
  eliminarCambio(id: number): Observable<any> {
    return this.http.delete(`${this.api}/cambios/${id}`);
  }
  transicionar(id: number, accion: string, comentario?: string): Observable<GcdCambio> {
    return this.http.post<GcdCambio>(`${this.api}/cambios/${id}/transicion`, { accion, comentario });
  }
  estadoMantis(id: number): Observable<any> {
    return this.http.get<any>(`${this.api}/cambios/${id}/mantis`);
  }

  /* Documentación */
  guardarDocumentacion(id: number, p: any): Observable<GcdCambio> {
    return this.http.patch<GcdCambio>(`${this.api}/cambios/${id}/documentacion`, p);
  }
  publicarDocumentacion(id: number): Observable<GcdCambio> {
    return this.http.post<GcdCambio>(`${this.api}/cambios/${id}/documentacion/publicar`, {});
  }
  listarDocumentacion(filtros: any = {}): Observable<Paginado<any>> {
    const params: any = {};
    if (filtros.search) params.search = filtros.search;
    if (filtros.idModulo) params.idModulo = filtros.idModulo;
    if (filtros.tipo) params.tipo = filtros.tipo;
    if (filtros.idVersion) params.idVersion = filtros.idVersion;
    if (filtros.page) params.page = filtros.page;
    if (filtros.limit) params.limit = filtros.limit;
    return this.http.get<Paginado<any>>(`${this.api}/documentacion`, { params });
  }

  /* Dashboard */
  dashboard(): Observable<any> {
    return this.http.get<any>(`${this.api}/dashboard`);
  }
}
