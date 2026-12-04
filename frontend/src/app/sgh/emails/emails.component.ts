import { Component, OnInit } from '@angular/core';
import { SwalService } from '../../core/services/swal.service';
import {
  SghEmail,
  SghEmailService,
} from './emails.component.service';

interface FormEmail {
  email: string;
  celular: string;
  soporte: boolean;
  cotizacion: boolean;
  activo: boolean;
}

@Component({
  selector: 'app-sgh-emails',
  standalone: false,
  templateUrl: './emails.component.html',
})
export class EmailsComponent implements OnInit {
  cargando = false;
  guardando = false;
  filtro = '';
  emails: SghEmail[] = [];
  editando: number | null = null;
  form: FormEmail = this.nuevoForm();

  constructor(
    private readonly service: SghEmailService,
    private readonly swal: SwalService,
  ) {}

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.service.listar().subscribe({
      next: (lista) => {
        this.emails = lista;
        this.cargando = false;
      },
      error: (e) => {
        this.cargando = false;
        this.error('Error al cargar los correos', e);
      },
    });
  }

  get filtradas(): SghEmail[] {
    const t = this.filtro.trim().toLowerCase();
    if (!t) return this.emails;
    return this.emails.filter(
      (e) =>
        e.email.toLowerCase().includes(t) ||
        String(e.celular || '').toLowerCase().includes(t),
    );
  }

  get activos(): number {
    return this.emails.filter((e) => e.activo === 1).length;
  }

  get conSoporte(): number {
    return this.emails.filter((e) => e.activo === 1 && e.envioSoporte === 1).length;
  }

  get conCotizacion(): number {
    return this.emails.filter((e) => e.activo === 1 && e.envioCotizacion === 1).length;
  }

  nuevo(): void {
    this.editando = null;
    this.form = this.nuevoForm();
  }

  editar(e: SghEmail): void {
    this.editando = e.idEmail;
    this.form = {
      email: e.email,
      celular: e.celular || '',
      soporte: e.envioSoporte === 1,
      cotizacion: e.envioCotizacion === 1,
      activo: e.activo === 1,
    };
  }

  cancelar(): void {
    this.nuevo();
  }

  guardar(): void {
    const email = this.form.email.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.swal.advertencia('Correo inválido', 'Escriba un correo electrónico válido.');
      return;
    }

    const celular = this.form.celular.trim();
    if (this.form.cotizacion && !celular) {
      this.swal.advertencia(
        'Celular requerido',
        'Si el contacto recibe cotizaciones, indique un celular para que aparezca en el PDF.',
      );
      return;
    }

    const payload = {
      email,
      celular,
      envio_soporte: this.form.soporte ? 1 : 0,
      envio_cotizacion: this.form.cotizacion ? 1 : 0,
    };

    this.guardando = true;
    const editando = this.editando;
    const peticion = editando
      ? this.service.actualizar(editando, {
          ...payload,
          activo: this.form.activo ? 1 : 0,
        })
      : this.service.crear(payload);

    peticion.subscribe({
      next: () => {
        this.guardando = false;
        this.nuevo();
        this.swal.exito(editando ? 'Correo actualizado' : 'Correo agregado');
        this.cargar();
      },
      error: (e) => {
        this.guardando = false;
        this.error('No se pudo guardar el correo', e);
      },
    });
  }

  desactivar(e: SghEmail): void {
    this.swal
      .confirmar({
        titulo: 'Desactivar correo',
        texto: `${e.email} dejará de recibir copias ocultas.`,
        textoConfirmar: 'Desactivar',
      })
      .then((ok) => {
        if (!ok) return;
        this.service.desactivar(e.idEmail).subscribe({
          next: () => {
            this.swal.exito('Correo desactivado');
            this.cargar();
          },
          error: (err) => this.error('No se pudo desactivar', err),
        });
      });
  }

  reactivar(e: SghEmail): void {
    this.service.actualizar(e.idEmail, { activo: 1 }).subscribe({
      next: () => {
        this.swal.exito('Correo reactivado');
        this.cargar();
      },
      error: (err) => this.error('No se pudo reactivar', err),
    });
  }

  private nuevoForm(): FormEmail {
    return {
      email: '',
      celular: '',
      soporte: false,
      cotizacion: false,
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
