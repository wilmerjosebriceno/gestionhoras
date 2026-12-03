/**
 * Construye el grafo GII a partir de la radiografía estática.
 * Entrada: archivos.csv, tablas.csv, tablas_compartidas.csv
 * Salida:  gii_modulos.csv, gii_clases.csv, gii_artefactos.csv, gii_relaciones.csv, estadisticas.json
 */

const fs = require('fs');
const path = require('path');
const OUT = __dirname;

const MODULES = {
  scg:    { nombre: 'Contabilidad General',              criticidad: 'alta'  },
  spg:    { nombre: 'Presupuesto de Gastos',             criticidad: 'alta'  },
  spi:    { nombre: 'Presupuesto de Ingresos',           criticidad: 'alta'  },
  scb:    { nombre: 'Caja y Banco',                      criticidad: 'alta'  },
  cxp:    { nombre: 'Cuentas por Pagar',                 criticidad: 'alta'  },
  soc:    { nombre: 'Compras y Obras',                   criticidad: 'alta'  },
  sol:    { nombre: 'Solicitudes',                       criticidad: 'media' },
  siv:    { nombre: 'Inventario y Almacén',              criticidad: 'alta'  },
  sbn:    { nombre: 'Bienes Nacionales',                 criticidad: 'media' },
  stb:    { nombre: 'Tributos y Retenciones',            criticidad: 'alta'  },
  sno:    { nombre: 'Nómina',                            criticidad: 'alta'  },
  srh:    { nombre: 'Talento Humano',                    criticidad: 'media' },
  svt:    { nombre: 'Viáticos',                          criticidad: 'media' },
  spr:    { nombre: 'Producción',                        criticidad: 'media' },
  sfv:    { nombre: 'Facturación y Ventas',              criticidad: 'alta'  },
  sss:    { nombre: 'Seguridad',                         criticidad: 'alta'  },
  cfg:    { nombre: 'Configuración',                     criticidad: 'alta'  },
  sigesp: { nombre: 'Núcleo SIGESP',                     criticidad: 'alta'  },
  apr:    { nombre: 'Apertura de Ejercicio',             criticidad: 'alta'  },
  rpc:    { nombre: 'Registro de Proveedores',           criticidad: 'media' },
  ins:    { nombre: 'Instalación y Data Básica',         criticidad: 'alta'  }
};

// Carpetas de respaldo / duplicados detectadas en el código
const IGNORAR = new Set(['core', 'nucleo', 'raiz', 'login',
  'sno_sin_cambios', 'sno_sin cambios', 'sfv0307', 'sfv27', 'soc_25-3-26']);

const csv = (f) => {
  const txt = fs.readFileSync(path.join(OUT, f), 'utf8').replace(/^\uFEFF/, '');
  const lines = txt.split(/\r?\n/).filter(Boolean);
  const headers = lines.shift().split(',');
  return lines.map(l => {
    const vals = [];
    let cur = '', q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (c === '"') {
        if (q && l[i + 1] === '"') { cur += '"'; i++; }
        else q = !q;
      } else if (c === ',' && !q) { vals.push(cur); cur = ''; }
      else cur += c;
    }
    vals.push(cur);
    const o = {};
    headers.forEach((h, i) => o[h] = vals[i] || '');
    return o;
  });
};

const esc = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const writeCsv = (name, rows, headers) => {
  const out = [headers.join(',')].concat(rows.map(r => headers.map(h => esc(r[h])).join(',')));
  fs.writeFileSync(path.join(OUT, name), '\uFEFF' + out.join('\r\n'), 'utf8');
  console.log(`OK ${name} (${rows.length})`);
};

const archivos = csv('archivos.csv');
const tablas = csv('tablas.csv');

// ------------------------------------------------------------
// 1. Módulos
// ------------------------------------------------------------
const modulos = Object.entries(MODULES).map(([code, m]) => ({
  codigo: 'MOD-' + code.toUpperCase(),
  nombre: m.nombre,
  stack: 'legacy',
  criticidad: m.criticidad,
  activo: true
}));
modulos.push({
  codigo: 'MOD-COMPARTIDO',
  nombre: 'Infraestructura de datos compartida',
  stack: 'legacy',
  criticidad: 'alta',
  activo: true
});

// ------------------------------------------------------------
// 2. Artefactos (tablas)
// ------------------------------------------------------------
const artefactos = [];
const artefactoPorTabla = new Map();

for (const t of tablas) {
  const mods = t.modulos.split('|').map(s => s.trim()).filter(m => m && !IGNORAR.has(m) && MODULES[m]);
  if (mods.length === 0) continue;
  const codigo = 'ART-TAB-' + t.tabla.toUpperCase();
  const modulo = mods.length === 1 ? 'MOD-' + mods[0].toUpperCase() : 'MOD-COMPARTIDO';
  artefactos.push({
    codigo,
    modulo_codigo: modulo,
    tipo: 'tabla_bd',
    referencia: t.tabla,
    descripcion: `Usada por ${mods.length} módulo(s)`
  });
  artefactoPorTabla.set(t.tabla, { codigo, mods, archivos: Number(t.archivos) });
}

// ------------------------------------------------------------
// 3. Clases (Models, Controllers, Reports)
// ------------------------------------------------------------
const clases = [];
const claseVista = new Set();
for (const a of archivos) {
  if (!MODULES[a.modulo]) continue;
  if (!['Models', 'Controllers', 'Reports'].includes(a.area)) continue;
  if (!a.clases) continue;
  const tipo = a.area === 'Models' ? 'servicio' : a.area === 'Controllers' ? 'controlador' : 'reporte';
  for (const c of a.clases.split('|').map(s => s.trim()).filter(Boolean)) {
    const codigo = `CLA-${a.modulo.toUpperCase()}-${c.toUpperCase()}`;
    if (claseVista.has(codigo)) continue;
    claseVista.add(codigo);
    clases.push({
      codigo,
      modulo_codigo: 'MOD-' + a.modulo.toUpperCase(),
      nombre: c,
      tipo,
      archivo_doc: a.ruta,
      confianza: 'alta'
    });
  }
}

// ------------------------------------------------------------
// 4. Relaciones
// ------------------------------------------------------------
const rels = [];
const relVista = new Set();
const addRel = (ot, oc, dt, dc, tipo, fuente, confianza, just) => {
  const k = `${ot}|${oc}|${dt}|${dc}|${tipo}`;
  if (relVista.has(k)) return;
  relVista.add(k);
  rels.push({
    origen_tipo: ot, origen_codigo: oc,
    destino_tipo: dt, destino_codigo: dc,
    tipo_relacion: tipo, fuente, confianza, justificacion: just, activo: true
  });
};

// 4.1 módulo -> artefacto (tabla), derivado de los archivos
const modTabla = new Map();
const claseTabla = new Map();

for (const a of archivos) {
  if (!MODULES[a.modulo]) continue;
  if (!a.tablas) continue;
  const tablasFile = a.tablas.split('|').map(s => s.trim()).filter(Boolean);
  const escritas = new Set((a.tablas_escritas || '').split('|').map(s => s.trim()).filter(Boolean));
  for (const t of tablasFile) {
    if (!artefactoPorTabla.has(t)) continue;
    const art = artefactoPorTabla.get(t).codigo;
    const mod = 'MOD-' + a.modulo.toUpperCase();
    const escribe = escritas.has(t);
    const kMod = `${mod}|${art}`;
    if (!modTabla.has(kMod)) modTabla.set(kMod, { mod, art, tabla: t, escribe: false });
    if (escribe) modTabla.get(kMod).escribe = true;

    if (['Models', 'Controllers', 'Reports'].includes(a.area) && a.clases) {
      for (const c of a.clases.split('|').map(s => s.trim()).filter(Boolean)) {
        const kCla = `CLA-${a.modulo.toUpperCase()}-${c.toUpperCase()}|${art}`;
        if (!claseTabla.has(kCla)) claseTabla.set(kCla, {
          clase: `CLA-${a.modulo.toUpperCase()}-${c.toUpperCase()}`,
          art,
          escribe: false
        });
        if (escribe) claseTabla.get(kCla).escribe = true;
      }
    }
  }
}

for (const v of modTabla.values()) {
  addRel('modulo', v.mod, 'artefacto', v.art, v.escribe ? 'escribe' : 'lee', 'codigo', 'alta',
    `${v.escribe ? 'Escribe' : 'Lee'} la tabla ${v.tabla}`);
}
for (const v of claseTabla.values()) {
  if (!claseVista.has(v.clase)) continue;
  addRel('clase', v.clase, 'artefacto', v.art, v.escribe ? 'escribe' : 'lee', 'codigo', 'alta',
    `La clase ${v.escribe ? 'escribe' : 'lee'} la tabla`);
}

// 4.2 módulo -> módulo (dependencias de código)
const deps = csv('dependencias_modulo.csv');
const pares = new Map();
for (const d of deps) {
  if (d.tipo === 'tabla_compartida') continue;
  if (!MODULES[d.origen] || !MODULES[d.destino]) continue;
  if (IGNORAR.has(d.destino) || IGNORAR.has(d.origen)) continue;
  const k = `${d.origen}|${d.destino}`;
  if (!pares.has(k)) pares.set(k, { origen: d.origen, destino: d.destino, peso: 0, evidencia: [] });
  const p = pares.get(k);
  p.peso += Number(d.peso);
  if (p.evidencia.length < 2) p.evidencia.push(d.evidencia);
}

for (const p of pares.values()) {
  addRel('modulo', 'MOD-' + p.origen.toUpperCase(), 'modulo', 'MOD-' + p.destino.toUpperCase(),
    'depende_de', 'codigo', 'alta', `Referencias de código: ${p.peso}`);
}

// ------------------------------------------------------------
// 5. Estadísticas
// ------------------------------------------------------------
const topTablas = tablas
  .map(t => {
    const mods = t.modulos.split('|').map(s => s.trim()).filter(m => MODULES[m]);
    return { tabla: t.tabla, archivos: Number(t.archivos), modulos: mods.length, lista: mods };
  })
  .filter(t => t.modulos > 0)
  .sort((a, b) => b.modulos - a.modulos || b.archivos - a.archivos);

const topPares = [...pares.values()].sort((a, b) => b.peso - a.peso).slice(0, 15);

const stats = {
  modulos: modulos.length,
  clases: clases.length,
  artefactos: artefactos.length,
  relaciones: rels.length,
  tablas_compartidas: topTablas.filter(t => t.modulos > 1).length,
  top_tablas: topTablas.slice(0, 20),
  top_pares: topPares.map(p => ({ par: `${p.origen} -> ${p.destino}`, peso: p.peso }))
};

writeCsv('gii_modulos.csv', modulos, ['codigo', 'nombre', 'stack', 'criticidad', 'activo']);
writeCsv('gii_clases.csv', clases, ['codigo', 'modulo_codigo', 'nombre', 'tipo', 'archivo_doc', 'confianza']);
writeCsv('gii_artefactos.csv', artefactos, ['codigo', 'modulo_codigo', 'tipo', 'referencia', 'descripcion']);
writeCsv('gii_relaciones.csv', rels, ['origen_tipo', 'origen_codigo', 'destino_tipo', 'destino_codigo', 'tipo_relacion', 'fuente', 'confianza', 'justificacion', 'activo']);
fs.writeFileSync(path.join(OUT, 'estadisticas.json'), JSON.stringify(stats, null, 2), 'utf8');
console.log(JSON.stringify({
  modulos: stats.modulos, clases: stats.clases, artefactos: stats.artefactos,
  relaciones: stats.relaciones, tablas_compartidas: stats.tablas_compartidas
}, null, 2));
