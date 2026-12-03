export const ETIQUETA_ESTADO: Record<string, string> = {
  borrador: 'Borrador',
  en_desarrollo: 'En desarrollo',
  en_pruebas: 'En pruebas',
  validado_tester: 'Validado por Tester',
  validado_gerencia: 'Validado por Gerencia',
  documentado: 'Documentado',
  publicado: 'Publicado',
  cerrado: 'Cerrado',
  rechazado: 'Rechazado',
};

export const CLASE_ESTADO: Record<string, string> = {
  borrador: 'bg-gray-100 text-gray-700',
  en_desarrollo: 'bg-blue-100 text-blue-700',
  en_pruebas: 'bg-amber-100 text-amber-700',
  validado_tester: 'bg-indigo-100 text-indigo-700',
  validado_gerencia: 'bg-purple-100 text-purple-700',
  documentado: 'bg-cyan-100 text-cyan-700',
  publicado: 'bg-emerald-100 text-emerald-700',
  cerrado: 'bg-emerald-600 text-white',
  rechazado: 'bg-red-100 text-red-700',
};

export const ETIQUETA_TIPO: Record<string, string> = {
  nuevo: 'Nuevo',
  mejora: 'Mejora',
  bugfix: 'Bugfix',
};

export const CLASE_TIPO: Record<string, string> = {
  nuevo: 'bg-emerald-100 text-emerald-700',
  mejora: 'bg-blue-100 text-blue-700',
  bugfix: 'bg-amber-100 text-amber-700',
};

export const ETIQUETA_VERSION: Record<string, string> = {
  planificada: 'Planificada',
  en_desarrollo: 'En desarrollo',
  en_pruebas: 'En pruebas',
  publicada: 'Publicada',
};

export const CLASE_VERSION: Record<string, string> = {
  planificada: 'bg-gray-100 text-gray-700',
  en_desarrollo: 'bg-blue-100 text-blue-700',
  en_pruebas: 'bg-amber-100 text-amber-700',
  publicada: 'bg-emerald-100 text-emerald-700',
};

export const ETIQUETA_PRIORIDAD: Record<string, string> = {
  baja: 'Baja',
  media: 'Media',
  alta: 'Alta',
};

export interface AccionTransicion {
  accion: string;
  label: string;
  clase: string;
}

const BOTON_BASE = 'px-3 py-1.5 text-sm rounded-lg text-white';

export function accionesPorEstado(estado: string): AccionTransicion[] {
  const a: AccionTransicion[] = [];
  switch (estado) {
    case 'borrador':
      a.push({ accion: 'iniciar_desarrollo', label: 'Iniciar desarrollo', clase: 'bg-blue-600 hover:bg-blue-700' });
      break;
    case 'en_desarrollo':
      a.push({ accion: 'enviar_pruebas', label: 'Enviar a pruebas', clase: 'bg-indigo-600 hover:bg-indigo-700' });
      break;
    case 'en_pruebas':
      a.push({ accion: 'aprobar_tester', label: 'Aprobar (Tester)', clase: 'bg-emerald-600 hover:bg-emerald-700' });
      a.push({ accion: 'rechazar_tester', label: 'Rechazar (Tester)', clase: 'bg-red-600 hover:bg-red-700' });
      break;
    case 'validado_tester':
      a.push({ accion: 'aprobar_gerencia', label: 'Aprobar (Gerencia)', clase: 'bg-emerald-600 hover:bg-emerald-700' });
      a.push({ accion: 'rechazar_gerencia', label: 'Rechazar (Gerencia)', clase: 'bg-red-600 hover:bg-red-700' });
      break;
    case 'validado_gerencia':
      a.push({ accion: 'documentar', label: 'Marcar documentado', clase: 'bg-cyan-600 hover:bg-cyan-700' });
      break;
    case 'documentado':
      a.push({ accion: 'publicar', label: 'Publicar', clase: 'bg-emerald-600 hover:bg-emerald-700' });
      break;
    case 'publicado':
      a.push({ accion: 'cerrar', label: 'Cerrar', clase: 'bg-gray-700 hover:bg-gray-800' });
      break;
  }
  if (['en_desarrollo', 'en_pruebas', 'validado_tester', 'validado_gerencia', 'documentado', 'publicado'].includes(estado)) {
    a.push({ accion: 'reabrir', label: 'Reabrir', clase: 'bg-gray-500 hover:bg-gray-600' });
  }
  return a;
}

export { BOTON_BASE };
