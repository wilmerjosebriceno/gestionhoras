import { Component, OnInit } from '@angular/core';
import { GcdModulo, GcdService } from '../services/gcd.service';
import { SwalService } from '../../core/services/swal.service';
import { ETIQUETA_TIPO, CLASE_TIPO } from '../gcd-labels';

const TIPOS = ['nuevo', 'mejora', 'bugfix'];

@Component({
  selector: 'app-gcd-documentacion',
  standalone: false,
  templateUrl: './documentacion.component.html',
})
export class DocumentacionComponent implements OnInit {
  cargando = false;
  docs: any[] = [];
  total = 0;
  page = 1;
  limit = 20;
  totalPaginas = 1;

  search = '';
  tipo = '';
  idModulo: number | null = null;
  tipos = TIPOS;
  modulos: GcdModulo[] = [];
  abierto: number | null = null;

  constructor(private readonly gcd: GcdService, private readonly swal: SwalService) {}

  ngOnInit(): void {
    this.gcd.catalogos().subscribe({
      next: (c) => (this.modulos = c.modulos),
      error: () => {},
    });
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.gcd
      .listarDocumentacion({ search: this.search, tipo: this.tipo, idModulo: this.idModulo || undefined, page: this.page, limit: this.limit })
      .subscribe({
        next: (res) => {
          this.docs = res.data;
          this.total = res.total;
          this.totalPaginas = res.totalPaginas;
          this.cargando = false;
        },
        error: (e) => {
          this.cargando = false;
          this.swal.error('Error al cargar la base de conocimiento', this.msg(e));
        },
      });
  }

  buscar(): void {
    this.page = 1;
    this.cargar();
  }

  toggle(id: number): void {
    this.abierto = this.abierto === id ? null : id;
  }

  irAPagina(p: number): void {
    if (p < 1 || p > this.totalPaginas) return;
    this.page = p;
    this.cargar();
  }

  etiquetaTipo(t: string): string {
    return ETIQUETA_TIPO[t] || t;
  }
  claseTipo(t: string): string {
    return CLASE_TIPO[t] || 'bg-gray-100 text-gray-700';
  }

  private msg(e: any): string {
    const m = e?.error?.message;
    return Array.isArray(m) ? m.join(' · ') : m || e?.message || 'Error desconocido';
  }
}
