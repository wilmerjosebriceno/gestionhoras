/** Fila del "Resumen por Nota". */
export interface ResumenNotaModelo {
  nota: string;
  empleado: string;
  clientes: string;
  registros: number;
  minutos: number;
  horas: number;
  tarifa: number;
  monto: number;
}

/** Datos completos de la hoja "Resumen por Nota". */
export interface ResumenModelo {
  desde: string;
  hasta: string;
  empleados: string;
  tarifa: number;
  filas: ResumenNotaModelo[];
  totalRegistros: number;
  totalMinutos: number;
  totalHoras: number;
  totalMonto: number;
}

/** Fila de la hoja "Consultoría". */
export interface ConsultoriaModelo {
  documento: string;
  fecha: string;
  cliente: string;
  tipo: string;
  proceso: string;
  consultor: string;
  situacion: string;
  horas: number;
  tarifa: number;
  monto: number;
  nota: string;
}

/** Fila de la hoja "Detalle Original" (segmentos de Scrin). */
export interface DetalleModelo {
  usuario: string;
  estado: string;
  proyectoScrin: string;
  empleado: string;
  fecha: string;
  inicio: string;
  fin: string;
  minutos: number;
  horas: number;
  tarifa: number;
  monto: number;
  offline: string;
  nota: string;
}
