import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface SghEmail {
  idEmail: number;
  email: string;
  celular?: string | null;
  envioSoporte: number;
  envioCotizacion: number;
  activo: number;
  creadoEn?: string;
  actualizadoEn?: string;
}

export interface CrearSghEmail {
  email: string;
  celular?: string;
  envio_soporte: number;
  envio_cotizacion: number;
}

export interface ActualizarSghEmail {
  email?: string;
  celular?: string;
  envio_soporte?: number;
  envio_cotizacion?: number;
  activo?: number;
}

@Injectable({ providedIn: 'root' })
export class SghEmailService {
  private readonly api = `${environment.apiUrl}/sgh/emails`;

  constructor(private readonly http: HttpClient) {}

  listar(filtro?: string): Observable<SghEmail[]> {
    let params = new HttpParams();
    if (filtro) params = params.set('filtro', filtro);
    return this.http.get<SghEmail[]>(this.api, { params });
  }

  crear(dto: CrearSghEmail): Observable<SghEmail> {
    return this.http.post<SghEmail>(this.api, dto);
  }

  actualizar(id: number, dto: ActualizarSghEmail): Observable<SghEmail> {
    return this.http.patch<SghEmail>(`${this.api}/${id}`, dto);
  }

  desactivar(id: number): Observable<SghEmail> {
    return this.http.delete<SghEmail>(`${this.api}/${id}`);
  }
}
