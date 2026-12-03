import { Component, OnInit } from '@angular/core';
import { forkJoin } from 'rxjs';
import { SwalService } from '../../core/services/swal.service';
import {
  GiiEstadoObjetivo,
  GiiRelacionAdmin,
  GiiService,
} from '../services/gii.service';

interface FormRelacion {
  origen_tipo: string;
  origen_codigo: string;
  destino_tipo: string;
  destino_codigo: string;
  tipo_relacion: string;
  justificacion: string;
  fuente: string;
  confianza: string;
  activo: boolean;
}

@Component({
  selector: 'app-gii-relaciones',
  standalone: false,
  templateUrl: './relaciones.component.html',
})
export class RelacionesComponent implements OnInit {
  cargando = false;
  guardando = false;
  importando = false;

  estado: GiiEstadoObjetivo[] = [];
  relaciones: GiiRelacionAdmin[] = [];
  total = 0;
  pagina = 1;
  limite = 25;

  filtroTipo = '';
  filtroFuente = '';
  filtroConfianza = '';
  texto = '';

  formVisible = false;
  editando: number | null = null;
  form: FormRelacion = this.nuevoForm();
  resultadoImport: string | null = null;

  readonly nodos = ['modulo', 'clase', 'funcionalidad', 'artefacto', 'escenario'];
  readonly tiposRelacion = [
    'invoca', 'depende_de', 'comparte_tabla', 'usa', 'escribe', 'lee',
    'recalcula', 'publica_evento', 'extiende', 'requiere_permiso',
  ];
  readonly fuentes = ['doc', 'experto', 'mantis', 'codigo'];
  readonly confianzas = ['alta', 'media', 'baja'];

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
      this.gii.adminEstado(),
      this.gii.adminRelaciones({
        tipo_relacion: this.filtroTipo,
        fuente: this.filtroFuente,
        confianza: this.filtroConfianza,
        texto: this.texto,
        pagina: this.pagina,
        limite: this.limite,
      }),
    ]).subscribe({
      next: ([estado, pagina]) => {
        this.estado = estado;
        this.relaciones = pagina.items;
        this.total = pagina.total;
        this.cargando = false;
      },
      error: (e) => {
        this.cargando = false;
        this.error('Error al cargar las relaciones', e);
      },
    });
  }

  aplicar(): void {
    this.pagina = 1;
    this.cargar();
  }

  get totalPaginas(): number {
    return Math.max(1, Math.ceil(this.total / this.limite));
  }

  irPagina(p: number): void {
    this.pagina = Math.min(this.totalPaginas, Math.max(1, p));
    this.cargar();
  }

  nueva(): void {
    this.editando = null;
    this.form = this.nuevoForm();
    this.formVisible = true;
  }

  editar(r: GiiRelacionAdmin): void {
    this.editando = r.id;
    this.form = {
      origen_tipo: r.origen_tipo,
      origen_codigo: r.origen_codigo,
      destino_tipo: r.destino_tipo,
      destino_codigo: r.destino_codigo,
      tipo_relacion: r.tipo_relacion,
      justificacion: r.justificacion ?? '',
      fuente: r.fuente,
      confianza: r.confianza,
      activo: r.activo,
    };
    this.formVisible = true;
  }

  cancelar(): void {
    this.formVisible = false;
    this.editando = null;
  }

  guardar(): void {
    const f = this.form;
    if (!f.origen_codigo.trim() || !f.destino_codigo.trim()) {
      this.swal.advertencia('Faltan datos', 'Indique el origen y el destino.');
      return;
    }

    this.guardando = true;

    if (this.editando) {
      this.gii
        .actualizarRelacion(this.editando, {
          justificacion: f.justificacion,
          fuente: f.fuente,
          confianza: f.confianza,
          activo: f.activo,
        })
        .subscribe({
          next: () => this.trasGuardar('Relación actualizada'),
          error: (e) => this.errorAlGuardar(e),
        });
      return;
    }

    this.gii
      .crearRelacion({
        origen_tipo: f.origen_tipo,
        origen_codigo: f.origen_codigo.trim(),
        destino_tipo: f.destino_tipo,
        destino_codigo: f.destino_codigo.trim(),
        tipo_relacion: f.tipo_relacion,
        justificacion: f.justificacion,
        fuente: f.fuente,
        confianza: f.confianza,
      })
      .subscribe({
        next: () => this.trasGuardar('Relación guardada'),
        error: (e) => this.errorAlGuardar(e),
      });
  }

  private trasGuardar(msg: string): void {
    this.guardando = false;
    this.formVisible = false;
    this.editando = null;
    this.swal.exito(msg);
    this.cargar();
  }

  private errorAlGuardar(e: any): void {
    this.guardando = false;
    this.error('No se pudo guardar la relación', e);
  }

  desactivar(r: GiiRelacionAdmin): void {
    this.swal
      .confirmar({
        titulo: 'Desactivar relación',
        texto: `${r.origen_codigo} → ${r.destino_codigo} (${r.tipo_relacion})`,
        textoConfirmar: 'Desactivar',
      })
      .then((ok) => {
        if (!ok) return;
        this.gii.actualizarRelacion(r.id, { activo: false }).subscribe({
          next: () => {
            this.swal.exito('Relación desactivada');
            this.cargar();
          },
          error: (e) => this.error('No se pudo desactivar', e),
        });
      });
  }

  exportar(): void {
    this.gii.exportarRelaciones().subscribe({
      next: ({ csv, filas }) => {
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'gii-relaciones.csv';
        a.click();
        URL.revokeObjectURL(url);
        this.swal.exito(`${filas} relaciones exportadas`);
      },
      error: (e) => this.error('No se pudo exportar', e),
    });
  }

  onFile(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const csv = String(reader.result ?? '');
      input.value = '';
      this.importar(csv);
    };
    reader.readAsText(file, 'utf-8');
  }

  private importar(csv: string): void {
    if (!csv.trim()) {
      this.swal.advertencia('Archivo vacío', 'El CSV no contiene datos.');
      return;
    }

    this.importando = true;
    this.resultadoImport = null;
    this.gii.importarRelaciones(csv).subscribe({
      next: (r) => {
        this.importando = false;
        this.resultadoImport =
          `${r.leidas} leídas · ${r.insertadas} insertadas · ` +
          `${r.actualizadas} actualizadas · ${r.errores.length} error(es)`;
        if (r.errores.length) {
          this.swal.advertencia('Importación con observaciones', this.resultadoImport);
        } else {
          this.swal.exito('Importación completada', this.resultadoImport);
        }
        this.cargar();
      },
      error: (e) => {
        this.importando = false;
        this.error('No se pudo importar', e);
      },
    });
  }

  private nuevoForm(): FormRelacion {
    return {
      origen_tipo: 'modulo',
      origen_codigo: '',
      destino_tipo: 'modulo',
      destino_codigo: '',
      tipo_relacion: 'depende_de',
      justificacion: '',
      fuente: 'experto',
      confianza: 'media',
      activo: true,
    };
  }

  private error(titulo: string, e: any): void {
    const msg = e?.error?.message || e?.message;
    this.swal.error(
      titulo,
      Array.isArray(msg) ? msg.join('. ') : msg || 'Intente nuevamente.',
    );
  }
}
