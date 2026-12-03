import { Component, OnInit } from '@angular/core';
import { GcdModulo, GcdProceso, GcdPersona, GcdRol, GcdService } from '../services/gcd.service';
import { SwalService } from '../../core/services/swal.service';

@Component({
  selector: 'app-gcd-catalogos',
  standalone: false,
  templateUrl: './catalogos.component.html',
})
export class CatalogosComponent implements OnInit {
  tab = 'modulos';
  cargando = false;

  modulos: GcdModulo[] = [];
  procesos: GcdProceso[] = [];
  personas: GcdPersona[] = [];
  roles: GcdRol[] = [];

  formModulo: any = { id: null, codigo: '', nombre: '', descripcion: '' };
  formProceso: any = { id: null, idModulo: null, codigo: '', nombre: '', descripcion: '' };
  formPersona: any = { id: null, nombre: '', correo: '', cargo: '', roles: [] };
  formRol: any = { codigo: '', nombre: '' };

  constructor(private readonly gcd: GcdService, private readonly swal: SwalService) {}

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.gcd.catalogos().subscribe({
      next: (c) => {
        this.modulos = c.modulos;
        this.procesos = c.procesos;
        this.personas = c.personas;
        this.roles = c.roles;
        this.cargando = false;
      },
      error: (e) => {
        this.cargando = false;
        this.swal.error('Error al cargar catálogos', this.msg(e));
      },
    });
  }

  nombreModulo(id: number): string {
    return this.modulos.find((m) => m.id_modulo === id)?.nombre || '—';
  }

  rolesCodigo(p: GcdPersona): string {
    return (p.roles_codigo || []).join(', ');
  }

  /* ---- Módulos ---- */
  nuevoModulo(): void {
    this.formModulo = { id: null, codigo: '', nombre: '', descripcion: '' };
  }
  editarModulo(m: GcdModulo): void {
    this.formModulo = { id: m.id_modulo, codigo: m.codigo, nombre: m.nombre, descripcion: m.descripcion || '' };
  }
  guardarModulo(): void {
    if (!this.formModulo.codigo?.trim() || !this.formModulo.nombre?.trim()) {
      this.swal.advertencia('Campos requeridos', 'Código y nombre son obligatorios.');
      return;
    }
    const p = { codigo: this.formModulo.codigo.trim(), nombre: this.formModulo.nombre.trim(), descripcion: this.formModulo.descripcion?.trim() || undefined };
    const req = this.formModulo.id ? this.gcd.actualizarModulo(this.formModulo.id, p) : this.gcd.crearModulo(p);
    req.subscribe({
      next: () => {
        this.swal.exito('Módulo guardado');
        this.nuevoModulo();
        this.cargar();
      },
      error: (e) => this.swal.error('No se pudo guardar', this.msg(e)),
    });
  }
  eliminarModulo(m: GcdModulo): void {
    this.swal.confirmar({ titulo: 'Eliminar módulo', texto: `¿Eliminar ${m.nombre}?`, textoConfirmar: 'Sí, eliminar' }).then((ok) => {
      if (!ok) return;
      this.gcd.eliminarModulo(m.id_modulo).subscribe({ next: () => { this.swal.exito('Módulo eliminado'); this.cargar(); }, error: (e) => this.swal.error('No se pudo eliminar', this.msg(e)) });
    });
  }

  /* ---- Procesos ---- */
  nuevoProceso(): void {
    this.formProceso = { id: null, idModulo: null, codigo: '', nombre: '', descripcion: '' };
  }
  editarProceso(p: GcdProceso): void {
    this.formProceso = { id: p.id_proceso, idModulo: p.id_modulo, codigo: p.codigo, nombre: p.nombre, descripcion: p.descripcion || '' };
  }
  guardarProceso(): void {
    if (!this.formProceso.idModulo || !this.formProceso.codigo?.trim() || !this.formProceso.nombre?.trim()) {
      this.swal.advertencia('Campos requeridos', 'Módulo, código y nombre son obligatorios.');
      return;
    }
    const p = { idModulo: Number(this.formProceso.idModulo), codigo: this.formProceso.codigo.trim(), nombre: this.formProceso.nombre.trim(), descripcion: this.formProceso.descripcion?.trim() || undefined };
    const req = this.formProceso.id ? this.gcd.actualizarProceso(this.formProceso.id, p) : this.gcd.crearProceso(p);
    req.subscribe({
      next: () => {
        this.swal.exito('Proceso guardado');
        this.nuevoProceso();
        this.cargar();
      },
      error: (e) => this.swal.error('No se pudo guardar', this.msg(e)),
    });
  }
  eliminarProceso(p: GcdProceso): void {
    this.swal.confirmar({ titulo: 'Eliminar proceso', texto: `¿Eliminar ${p.nombre}?`, textoConfirmar: 'Sí, eliminar' }).then((ok) => {
      if (!ok) return;
      this.gcd.eliminarProceso(p.id_proceso).subscribe({ next: () => { this.swal.exito('Proceso eliminado'); this.cargar(); }, error: (e) => this.swal.error('No se pudo eliminar', this.msg(e)) });
    });
  }

  /* ---- Personas ---- */
  nuevoPersona(): void {
    this.formPersona = { id: null, nombre: '', correo: '', cargo: '', roles: [] };
  }
  editarPersona(p: GcdPersona): void {
    this.formPersona = { id: p.id_persona, nombre: p.nombre, correo: p.correo || '', cargo: p.cargo || '', roles: p.roles || [] };
  }
  toggleRol(id: number): void {
    const idx = (this.formPersona.roles || []).indexOf(id);
    if (idx >= 0) this.formPersona.roles.splice(idx, 1);
    else this.formPersona.roles.push(id);
  }
  tieneRol(id: number): boolean {
    return (this.formPersona.roles || []).includes(id);
  }
  guardarPersona(): void {
    if (!this.formPersona.nombre?.trim()) {
      this.swal.advertencia('Campo requerido', 'El nombre es obligatorio.');
      return;
    }
    const p = {
      nombre: this.formPersona.nombre.trim(),
      correo: this.formPersona.correo?.trim() || undefined,
      cargo: this.formPersona.cargo?.trim() || undefined,
      roles: this.formPersona.roles || [],
    };
    const req = this.formPersona.id ? this.gcd.actualizarPersona(this.formPersona.id, p) : this.gcd.crearPersona(p);
    req.subscribe({
      next: () => {
        this.swal.exito('Persona guardada');
        this.nuevoPersona();
        this.cargar();
      },
      error: (e) => this.swal.error('No se pudo guardar', this.msg(e)),
    });
  }
  eliminarPersona(p: GcdPersona): void {
    this.swal.confirmar({ titulo: 'Eliminar persona', texto: `¿Eliminar ${p.nombre}?`, textoConfirmar: 'Sí, eliminar' }).then((ok) => {
      if (!ok) return;
      this.gcd.eliminarPersona(p.id_persona).subscribe({ next: () => { this.swal.exito('Persona eliminada'); this.cargar(); }, error: (e) => this.swal.error('No se pudo eliminar', this.msg(e)) });
    });
  }

  /* ---- Roles ---- */
  guardarRol(): void {
    if (!this.formRol.codigo?.trim() || !this.formRol.nombre?.trim()) {
      this.swal.advertencia('Campos requeridos', 'Código y nombre son obligatorios.');
      return;
    }
    this.gcd.crearRol({ codigo: this.formRol.codigo.trim(), nombre: this.formRol.nombre.trim() }).subscribe({
      next: () => {
        this.swal.exito('Rol guardado');
        this.formRol = { codigo: '', nombre: '' };
        this.cargar();
      },
      error: (e) => this.swal.error('No se pudo guardar', this.msg(e)),
    });
  }

  private msg(e: any): string {
    const m = e?.error?.message;
    return Array.isArray(m) ? m.join(' · ') : m || e?.message || 'Error desconocido';
  }
}
