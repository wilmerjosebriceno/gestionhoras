/**
 * Radiografía estática de SIGESP ERP v3
 * - Recorre el backend PHP (Controllers / Models / dao / Reports / main / class ...)
 * - Extrae tablas SQL, includes, clases e instanciaciones
 * - Filtra tablas contra el catálogo real de PostgreSQL (tablas_bd.txt)
 *
 * Uso:
 *   node scan-sigesp.js
 *
 * Salida: CSV + resumen.json en la misma carpeta
 */

const fs = require('fs');
const path = require('path');

const ROOT = process.env.SIGESP_ROOT || 'C:/xampp/htdocs/SigespERPv3/php';
const DOCS = process.env.SIGESP_DOCS || 'C:/xampp/htdocs/SigespERPv3/documentos';
const OUT = __dirname;

const EXCLUDE_DIRS = new Set([
  'vendor', '.git', 'node_modules', 'assets', 'docs', '.angular', 'dist', 'php__'
]);

const RESERVED = new Set([
  'select', 'lateral', 'unnest', 'generate_series', 'values', 'set', 'where',
  'only', 'dual', 'table', 'json_each', 'jsonb_array_elements', 'json_array_elements',
  'jsonb_to_recordset', 'json_to_recordset', 'regexp_split_to_table', 'current_date',
  'current_timestamp', 'now', 'public', 'pg_catalog', 'information_schema'
]);

// ------------------------------------------------------------
// Catálogo real de tablas
// ------------------------------------------------------------
const TABLES_FILE = path.join(OUT, 'tablas_bd.txt');
const dbTables = fs.existsSync(TABLES_FILE)
  ? new Set(fs.readFileSync(TABLES_FILE, 'utf8').split(/\r?\n/).map(s => s.trim().toLowerCase()).filter(Boolean))
  : new Set();

// ------------------------------------------------------------
// Utilidades
// ------------------------------------------------------------
function walk(dir, acc) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.htaccess') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (EXCLUDE_DIRS.has(entry.name)) continue;
      walk(full, acc);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.php')) {
      acc.push(full);
    }
  }
  return acc;
}

function relOf(full) {
  return path.relative(ROOT, full).replace(/\\/g, '/');
}

function areaOf(rel) {
  const p = rel.split('/');
  return p.length === 1 ? 'raiz' : p[0];
}

function moduleOf(rel) {
  const p = rel.split('/');
  const area = p[0];
  if (['Controllers', 'Models', 'Reports', 'dao'].includes(area)) {
    return p.length >= 3 ? p[1].toLowerCase() : 'core';
  }
  return 'nucleo';
}

function uniq(arr) {
  return [...new Set(arr)];
}

function csvEscape(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function writeCsv(name, rows, headers) {
  const lines = [headers.join(',')];
  for (const r of rows) lines.push(headers.map(h => csvEscape(r[h])).join(','));
  fs.writeFileSync(path.join(OUT, name), '\uFEFF' + lines.join('\r\n'), 'utf8');
  console.log(`OK ${name} (${rows.length} filas)`);
}

// ------------------------------------------------------------
// Extracción
// ------------------------------------------------------------
const SQL_PATTERNS = [
  /\bfrom\s+(?:public\.)?([a-z_][a-z0-9_$]*)/gi,
  /\bjoin\s+(?:public\.)?([a-z_][a-z0-9_$]*)/gi,
  /\binsert\s+into\s+(?:public\.)?([a-z_][a-z0-9_$]*)/gi,
  /\bupdate\s+(?:public\.)?([a-z_][a-z0-9_$]*)/gi,
  /\bdelete\s+from\s+(?:public\.)?([a-z_][a-z0-9_$]*)/gi,
  /\btruncate\s+(?:table\s+)?(?:public\.)?([a-z_][a-z0-9_$]*)/gi
];

const WRITE_PATTERNS = [
  /\binsert\s+into\s+(?:public\.)?([a-z_][a-z0-9_$]*)/gi,
  /\bupdate\s+(?:public\.)?([a-z_][a-z0-9_$]*)/gi,
  /\bdelete\s+from\s+(?:public\.)?([a-z_][a-z0-9_$]*)/gi,
  /\btruncate\s+(?:table\s+)?(?:public\.)?([a-z_][a-z0-9_$]*)/gi
];

const INCLUDE_RE = /(?:require|include)(?:_once)?\s*\(?\s*['"]([^'"]+)['"]/gi;
const CLASS_RE = /\b(?:abstract\s+|final\s+)?class\s+([A-Za-z_]\w*)/g;
const NEW_RE = /\bnew\s+([A-Za-z_]\w*)/g;
const STATIC_RE = /\b([A-Za-z_]\w*)::/g;
const FUNCTION_RE = /\bfunction\s+([A-Za-z_]\w*)/g;

const files = [];
for (const full of walk(ROOT, [])) {
  const rel = relOf(full);
  const src = fs.readFileSync(full, 'utf8');

  const tables = [];
  for (const re of SQL_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src)) !== null) {
      const t = m[1].toLowerCase();
      if (RESERVED.has(t)) continue;
      if (dbTables.size > 0 && !dbTables.has(t)) continue;
      tables.push(t);
    }
  }

  const writes = [];
  for (const re of WRITE_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src)) !== null) {
      const t = m[1].toLowerCase();
      if (RESERVED.has(t)) continue;
      if (dbTables.size > 0 && !dbTables.has(t)) continue;
      writes.push(t);
    }
  }
  const writeSet = new Set(writes);
  const reads = tables.filter(t => !writeSet.has(t));

  const includes = [];
  INCLUDE_RE.lastIndex = 0;
  let mi;
  while ((mi = INCLUDE_RE.exec(src)) !== null) {
    const raw = mi[1];
    if (raw.includes('://') || raw.startsWith('php://')) continue;
    const resolved = path.resolve(path.dirname(full), raw);
    includes.push(fs.existsSync(resolved) ? relOf(resolved) : raw.replace(/\\/g, '/'));
  }

  const classes = [];
  CLASS_RE.lastIndex = 0;
  let mc;
  while ((mc = CLASS_RE.exec(src)) !== null) classes.push(mc[1]);

  const news = [];
  NEW_RE.lastIndex = 0;
  let mn;
  while ((mn = NEW_RE.exec(src)) !== null) news.push(mn[1]);

  const statics = [];
  STATIC_RE.lastIndex = 0;
  let ms;
  while ((ms = STATIC_RE.exec(src)) !== null) {
    if (ms[1] !== 'self' && ms[1] !== 'parent' && ms[1] !== 'static') statics.push(ms[1]);
  }

  const funcs = [];
  FUNCTION_RE.lastIndex = 0;
  let mf;
  while ((mf = FUNCTION_RE.exec(src)) !== null) funcs.push(mf[1]);

  files.push({
    rel,
    area: areaOf(rel),
    modulo: moduleOf(rel),
    lineas: src.split(/\r?\n/).length,
    tablas: uniq(tables),
    tablas_escritas: uniq(writes),
    tablas_leidas: uniq(reads),
    includes: uniq(includes),
    clases: uniq(classes),
    instancias: uniq(news),
    estaticas: uniq(statics),
    funciones: uniq(funcs),
    sql_hits: tables.length
  });
}

// ------------------------------------------------------------
// Mapa clase -> módulo (para dependencias cruzadas)
// ------------------------------------------------------------
const classToModule = new Map();
const classToFile = new Map();
for (const f of files) {
  for (const c of f.clases) {
    classToModule.set(c, f.modulo);
    classToFile.set(c, f.rel);
  }
}

const crossRefs = []; // {origen_modulo, destino_modulo, tipo, clase, archivo}
for (const f of files) {
  const refs = uniq([...f.instancias, ...f.estaticas]);
  for (const r of refs) {
    const dest = classToModule.get(r);
    if (!dest) continue;
    if (dest === f.modulo) continue;
    crossRefs.push({
      origen: f.modulo,
      destino: dest,
      tipo: f.instancias.includes(r) ? 'instancia' : 'estatica',
      clase: r,
      archivo: f.rel
    });
  }
}

// ------------------------------------------------------------
// Agregados: tablas
// ------------------------------------------------------------
const tableMap = new Map(); // tabla -> {archivos:Set, modulos:Set, areas:Set, ejemplos:Set}
for (const f of files) {
  for (const t of f.tablas) {
    if (!tableMap.has(t)) tableMap.set(t, { archivos: new Set(), modulos: new Set(), areas: new Set(), ejemplos: new Set() });
    const e = tableMap.get(t);
    e.archivos.add(f.rel);
    e.modulos.add(f.modulo);
    e.areas.add(f.area);
    if (e.ejemplos.size < 3) e.ejemplos.add(f.rel);
  }
}

const tableRows = [...tableMap.entries()].map(([tabla, v]) => ({
  tabla,
  archivos: v.archivos.size,
  modulos_count: v.modulos.size,
  modulos: [...v.modulos].sort().join(' | '),
  areas: [...v.areas].sort().join(' | '),
  ejemplos: [...v.ejemplos].join(' | ')
})).sort((a, b) => b.archivos - a.archivos);

const sharedRows = tableRows.filter(r => r.modulos_count > 1);

// ------------------------------------------------------------
// Agregados: módulos
// ------------------------------------------------------------
const moduleMap = new Map();
for (const f of files) {
  if (!moduleMap.has(f.modulo)) moduleMap.set(f.modulo, {
    archivos: 0, modelos: 0, controladores: 0, daos: 0, reportes: 0,
    lineas: 0, tablas: new Set(), tablasCompartidas: new Set()
  });
  const m = moduleMap.get(f.modulo);
  m.archivos++;
  m.lineas += f.lineas;
  if (f.area === 'Models') m.modelos++;
  if (f.area === 'Controllers') m.controladores++;
  if (f.area === 'dao') m.daos++;
  if (f.area === 'Reports') m.reportes++;
  for (const t of f.tablas) m.tablas.add(t);
}

for (const [tabla, v] of tableMap.entries()) {
  if (v.modulos.size > 1) {
    for (const mod of v.modulos) {
      if (moduleMap.has(mod)) moduleMap.get(mod).tablasCompartidas.add(tabla);
    }
  }
}

const moduleRows = [...moduleMap.entries()].map(([modulo, v]) => ({
  modulo,
  archivos: v.archivos,
  modelos: v.modelos,
  controladores: v.controladores,
  daos: v.daos,
  reportes: v.reportes,
  lineas: v.lineas,
  tablas_distintas: v.tablas.size,
  tablas_compartidas: v.tablasCompartidas.size
})).sort((a, b) => b.archivos - a.archivos);

// ------------------------------------------------------------
// Dependencias módulo -> módulo
//   peso = nº de referencias estáticas/instancias + tablas compartidas
// ------------------------------------------------------------
const depMap = new Map();
function addDep(origen, destino, tipo, evidencia) {
  if (origen === destino) return;
  const k = `${origen}->${destino}|${tipo}`;
  if (!depMap.has(k)) depMap.set(k, { origen, destino, tipo, peso: 0, evidencia: new Set() });
  const d = depMap.get(k);
  d.peso++;
  if (d.evidencia.size < 3) d.evidencia.add(evidencia);
}

for (const c of crossRefs) {
  addDep(c.origen, c.destino, `codigo:${c.tipo}`, `${c.clase} (${c.archivo})`);
}

// Tablas compartidas generan acoplamiento débil entre pares de módulos
for (const [, v] of tableMap.entries()) {
  const mods = [...v.modulos];
  if (mods.length < 2 || mods.length > 6) continue;
  for (let i = 0; i < mods.length; i++) {
    for (let j = i + 1; j < mods.length; j++) {
      addDep(mods[i], mods[j], 'tabla_compartida', 'ver tabla');
      addDep(mods[j], mods[i], 'tabla_compartida', 'ver tabla');
    }
  }
}

const depRows = [...depMap.values()].map(d => ({
  origen: d.origen,
  destino: d.destino,
  tipo: d.tipo,
  peso: d.peso,
  evidencia: [...d.evidencia].join(' | ')
})).sort((a, b) => b.peso - a.peso);

// ------------------------------------------------------------
// Archivos
// ------------------------------------------------------------
const fileRows = files.map(f => ({
  ruta: f.rel,
  area: f.area,
  modulo: f.modulo,
  lineas: f.lineas,
  clases: f.clases.join(' | '),
  tablas: f.tablas.join(' | '),
  tablas_escritas: f.tablas_escritas.join(' | '),
  tablas_leidas: f.tablas_leidas.join(' | '),
  includes: f.includes.join(' | '),
  instancias: f.instancias.join(' | '),
  estaticas: f.estaticas.join(' | ')
}));

// ------------------------------------------------------------
// Documentación
// ------------------------------------------------------------
const docRows = [];
if (fs.existsSync(DOCS)) {
  for (const mod of fs.readdirSync(DOCS, { withFileTypes: true })) {
    if (!mod.isDirectory()) continue;
    const dir = path.join(DOCS, mod.name);
    const mds = fs.readdirSync(dir).filter(n => n.toLowerCase().endsWith('.md'));
    if (mds.length === 0) continue;
    let bytes = 0;
    for (const md of mds) bytes += fs.statSync(path.join(dir, md)).size;
    docRows.push({
      carpeta: mod.name,
      archivos_md: mds.length,
      kb: Math.round(bytes / 1024),
      archivos: mds.join(' | ')
    });
  }
}

// ------------------------------------------------------------
// Salidas
// ------------------------------------------------------------
writeCsv('archivos.csv', fileRows, ['ruta', 'area', 'modulo', 'lineas', 'clases', 'tablas', 'tablas_escritas', 'tablas_leidas', 'includes', 'instancias', 'estaticas']);
writeCsv('tablas.csv', tableRows, ['tabla', 'archivos', 'modulos_count', 'modulos', 'areas', 'ejemplos']);
writeCsv('tablas_compartidas.csv', sharedRows, ['tabla', 'archivos', 'modulos_count', 'modulos', 'areas', 'ejemplos']);
writeCsv('modulos.csv', moduleRows, ['modulo', 'archivos', 'modelos', 'controladores', 'daos', 'reportes', 'lineas', 'tablas_distintas', 'tablas_compartidas']);
writeCsv('dependencias_modulo.csv', depRows, ['origen', 'destino', 'tipo', 'peso', 'evidencia']);
writeCsv('documentacion.csv', docRows, ['carpeta', 'archivos_md', 'kb', 'archivos']);

const summary = {
  raiz: ROOT,
  archivos_php: files.length,
  lineas_php: files.reduce((a, f) => a + f.lineas, 0),
  tablas_bd_catalogo: dbTables.size,
  tablas_referenciadas: tableRows.length,
  tablas_compartidas: sharedRows.length,
  modulos: moduleRows.length,
  dependencias_codigo: depRows.filter(d => d.tipo.startsWith('codigo')).length,
  dependencias_tabla: depRows.filter(d => d.tipo === 'tabla_compartida').length,
  top_tablas: tableRows.slice(0, 15),
  top_modulos: moduleRows,
  docs: docRows
};
fs.writeFileSync(path.join(OUT, 'resumen.json'), JSON.stringify(summary, null, 2), 'utf8');
console.log('OK resumen.json');
console.log(JSON.stringify({
  archivos_php: summary.archivos_php,
  tablas_referenciadas: summary.tablas_referenciadas,
  tablas_compartidas: summary.tablas_compartidas,
  modulos: summary.modulos
}, null, 2));
