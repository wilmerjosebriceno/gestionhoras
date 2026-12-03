import { Component, OnInit } from '@angular/core';
import { GcdVersion, GcdService } from '../services/gcd.service';
import { SwalService } from '../../core/services/swal.service';
import { ETIQUETA_VERSION, CLASE_VERSION } from '../gcd-labels';

@Component({
  selector: 'app-gcd-versiones',
  standalone: false,
  templateUrl: './versiones.component.html',
})
export class VersionesComponent implements OnInit {
  cargando = false;
  versiones: GcdVersion[] = [];

  mostrarForm = false;
  guardando = false;
  form: any = { numero: '', nombre: '', descripcion: '', fechaPlanificada: '', estado: 'planificada' };

  release: any = null;

  constructor(private readonly gcd: GcdService, private readonly swal: SwalService) {}

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.gcd.listarVersiones().subscribe({
      next: (v) => {
        this.versiones = v;
        this.cargando = false;
      },
      error: (e) => {
        this.cargando = false;
        this.swal.error('Error al cargar versiones', this.msg(e));
      },
    });
  }

  nuevo(): void {
    this.form = { numero: '', nombre: '', descripcion: '', fechaPlanificada: '', estado: 'planificada' };
    this.gcd.siguienteNumero().subscribe({
      next: (r) => (this.form.numero = r.numero),
      error: () => {},
    });
    this.mostrarForm = true;
  }

  cancelar(): void {
    this.mostrarForm = false;
  }

  guardar(): void {
    if (!this.form.numero?.trim()) {
      this.swal.advertencia('Campo requerido', 'El número de versión es obligatorio.');
      return;
    }
    this.guardando = true;
    this.gcd
      .crearVersion({
        numero: this.form.numero.trim(),
        nombre: this.form.nombre?.trim() || undefined,
        descripcion: this.form.descripcion?.trim() || undefined,
        fechaPlanificada: this.form.fechaPlanificada || undefined,
        estado: this.form.estado,
      })
      .subscribe({
        next: () => {
          this.guardando = false;
          this.mostrarForm = false;
          this.swal.exito('Versión creada');
          this.cargar();
        },
        error: (e) => {
          this.guardando = false;
          this.swal.error('No se pudo crear', this.msg(e));
        },
      });
  }

  publicar(v: GcdVersion): void {
    this.swal
      .confirmar({
        titulo: `Publicar ${v.numero}`,
        texto: 'Se cerrarán todos sus cambios que estén documentados y se generarán las Release Notes.',
        textoConfirmar: 'Sí, publicar',
      })
      .then((ok) => {
        if (!ok) return;
        this.gcd.publicarVersion(v.id_version).subscribe({
          next: () => {
            this.swal.exito('Versión publicada');
            this.cargar();
          },
          error: (e) => this.swal.error('No se pudo publicar', this.msg(e)),
        });
      });
  }

  verReleaseNotes(v: GcdVersion): void {
    this.gcd.releaseNotes(v.id_version).subscribe({
      next: (r) => (this.release = r),
      error: (e) => this.swal.error('No se pudo generar', this.msg(e)),
    });
  }

  cerrarRelease(): void {
    this.release = null;
  }

  eliminar(v: GcdVersion): void {
    this.swal
      .confirmar({ titulo: 'Eliminar versión', texto: `¿Eliminar ${v.numero}?`, textoConfirmar: 'Sí, eliminar' })
      .then((ok) => {
        if (!ok) return;
        this.gcd.eliminarVersion(v.id_version).subscribe({
          next: () => {
            this.swal.exito('Versión eliminada');
            this.cargar();
          },
          error: (e) => this.swal.error('No se pudo eliminar', this.msg(e)),
        });
      });
  }

  etiqueta(e: string): string {
    return ETIQUETA_VERSION[e] || e;
  }
  clase(e: string): string {
    return CLASE_VERSION[e] || 'bg-gray-100 text-gray-700';
  }

  private msg(e: any): string {
    const m = e?.error?.message;
    return Array.isArray(m) ? m.join(' · ') : m || e?.message || 'Error desconocido';
  }
}
