/**
 * Extrae eventos (método -> tablas) del backend PHP de SIGESP.
 * Un "evento" es una operación concreta: CalculatePayrollModel::calculate, etc.
 *
 * Entrada: tablas_bd.txt (catálogo real de tablas)
 * Salida:  gii_eventos.csv
 */

const fs = require('fs');
const path = require('path');

const ROOT = process.env.SIGESP_ROOT || 'C:/xampp/htdocs/SigespERPv3/php';
const OUT = __dirname;
const EXCLUDE_DIRS = new Set(['vendor', '.git', 'node_modules', 'assets', 'docs', '.angular', 'dist', 'php__']);

const TABLES_FILE = path.join(OUT, 'tablas_bd.txt');
const dbTables = new Set(
  fs.readFileSync(TABLES_FILE, 'utf8').split(/\r?\n/).map(s => s.trim().toLowerCase()).filter(Boolean)
);

const RESERVED = new Set([
  'select','lateral','unnest','generate_series','values','set','where','only','dual','table',
  'json_each','jsonb_array_elements','json_array_elements','jsonb_to_recordset','json_to_recordset',
  'regexp_split_to_table','current_date','current_timestamp','now','public','pg_catalog','information_schema'
]);

const READ_PATTERNS = [
  /\bfrom\s+(?:public\.)?([a-z_][a-z0-9_$]*)/gi,
  /\bjoin\s+(?:public\.)?([a-z_][a-z0-9_$]*)/gi
];
const WRITE_PATTERNS = [
  /\binsert\s+into\s+(?:public\.)?([a-z_][a-z0-9_$]*)/gi,
  /\bupdate\s+(?:public\.)?([a-z_][a-z0-9_$]*)/gi,
  /\bdelete\s+from\s+(?:public\.)?([a-z_][a-z0-9_$]*)/gi,
  /\btruncate\s+(?:table\s+)?(?:public\.)?([a-z_][a-z0-9_$]*)/gi
];

function walk(dir, acc) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') && e.name !== '.htaccess') continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (EXCLUDE_DIRS.has(e.name)) continue;
      walk(full, acc);
    } else if (e.isFile() && e.name.toLowerCase().endsWith('.php')) acc.push(full);
  }
  return acc;
}

const relOf = f => path.relative(ROOT, f).replace(/\\/g, '/');
const areaOf = r => { const p = r.split('/'); return p.length === 1 ? 'raiz' : p[0]; };
function moduleOf(rel) {
  const p = rel.split('/');
  if (['Controllers', 'Models', 'Reports', 'dao'].includes(p[0])) return p.length >= 3 ? p[1].toLowerCase() : 'core';
  return 'nucleo';
}
const uniq = a => [...new Set(a)];
const esc = v => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function extractTables(text) {
  const reads = [], writes = [];
  for (const re of READ_PATTERNS) {
    re.lastIndex = 0; let m;
    while ((m = re.exec(text)) !== null) {
      const t = m[1].toLowerCase();
      if (RESERVED.has(t) || !dbTables.has(t)) continue;
      reads.push(t);
    }
  }
  for (const re of WRITE_PATTERNS) {
    re.lastIndex = 0; let m;
    while ((m = re.exec(text)) !== null) {
      const t = m[1].toLowerCase();
      if (RESERVED.has(t) || !dbTables.has(t)) continue;
      writes.push(t);
    }
  }
  const w = new Set(writes);
  return { writes: uniq(writes), reads: uniq(reads.filter(t => !w.has(t))) };
}

// Devuelve el cuerpo entre llaves de una función, ignorando llaves en cadenas
function bodyAfter(src, openIdx) {
  let depth = 0, i = openIdx, quote = null;
  for (; i < src.length; i++) {
    const c = src[i], prev = src[i - 1];
    if (quote) {
      if (c === quote && prev !== '\\') quote = null;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i++; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return src.slice(openIdx + 1, i); }
  }
  return src.slice(openIdx + 1);
}

function normalizeSql(text) {
  // Une concatenaciones PHP del tipo: " INSERT INTO " . self::table . " ("
  return text
    .replace(/["']\s*\.\s*([A-Za-z_]\w*)\s*\.\s*["']/g, ' $1 ')
    .replace(/["']\s*\.\s*/g, ' ')
    .replace(/\s*\.\s*["']/g, ' ');
}

const rows = [];
const seen = new Set();

for (const full of walk(ROOT, [])) {
  const rel = relOf(full);
  const mod = moduleOf(rel);
  if (!['Controllers', 'Models', 'Reports', 'dao'].includes(areaOf(rel))) continue;

  const src = fs.readFileSync(full, 'utf8');

  // Constantes de tabla: const table = "x"; private static $table = "x";
  const constantes = {};
  for (const cre of [
    /\bconst\s+(\w+)\s*=\s*['"]([^'"]+)['"]/g,
    /\b(?:private|protected|public)?\s*static\s+\$(\w+)\s*=\s*['"]([^'"]+)['"]/g
  ]) {
    let cm;
    while ((cm = cre.exec(src)) !== null) constantes[cm[1]] = cm[2];
  }

  // posiciones de clases para asignar la función a la clase correcta
  const classRe = /\b(?:abstract\s+|final\s+)?class\s+([A-Za-z_]\w*)/g;
  const classes = [];
  let cm;
  while ((cm = classRe.exec(src)) !== null) classes.push({ name: cm[1], idx: cm.index });

  const fnRe = /\bfunction\s+([A-Za-z_]\w*)\s*\(/g;
  let fm;
  while ((fm = fnRe.exec(src)) !== null) {
    const name = fm[1];
    if (name.startsWith('__')) continue;
    const open = src.indexOf('{', fm.index);
    if (open === -1) continue;
    let body = bodyAfter(src, open);
    if (!body) continue;

    // Resolver tablas referenciadas por constantes de clase
    for (const [k, v] of Object.entries(constantes)) {
      body = body.replace(new RegExp(`self::\\$?${k}\\b`, 'g'), v);
    }
    body = normalizeSql(body);

    // Llamadas a otros métodos estáticos: Clase::metodo(
    const llamadas = [];
    const callRe = /\b([A-Za-z_]\w*)::([A-Za-z_]\w*)\s*\(/g;
    let ca;
    while ((ca = callRe.exec(body)) !== null) {
      if (['self', 'parent', 'static'].includes(ca[1])) continue;
      llamadas.push(`${ca[1]}::${ca[2]}`);
    }

    const { writes, reads } = extractTables(body);
    if (writes.length === 0 && reads.length === 0 && llamadas.length === 0) continue;

    let cls = classes.filter(c => c.idx < fm.index).pop()?.name;
    if (!cls) cls = path.basename(full, '.php');

    const claseCodigo = `CLA-${mod.toUpperCase()}-${cls.toUpperCase()}`;
    const eventoCodigo = `EVT-${mod.toUpperCase()}-${cls.toUpperCase()}-${name.toUpperCase()}`;

    if (seen.has(eventoCodigo)) {
      // mismo método declarado dos veces: unir tablas
      const prev = rows.find(r => r.codigo === eventoCodigo);
      if (prev) {
        prev.tablas_escritas = uniq([...prev.tablas_escritas, ...writes]);
        prev.tablas_leidas = uniq([...prev.tablas_leidas, ...reads]);
        prev.llamadas = uniq([...prev.llamadas, ...llamadas]);
      }
      continue;
    }
    seen.add(eventoCodigo);

    rows.push({
      codigo: eventoCodigo,
      modulo_codigo: `MOD-${mod.toUpperCase()}`,
      clase_codigo: claseCodigo,
      clase: cls,
      metodo: name,
      archivo: rel,
      tablas_escritas: writes,
      tablas_leidas: reads,
      llamadas: uniq(llamadas),
      total_tablas: writes.length + reads.length
    });
  }
}

const header = ['codigo','modulo_codigo','clase_codigo','clase','metodo','archivo','tablas_escritas','tablas_leidas','llamadas','total_tablas'];
const lines = [header.join(',')];
for (const r of rows) {
  lines.push([
    r.codigo, r.modulo_codigo, r.clase_codigo, r.clase, r.metodo, r.archivo,
    r.tablas_escritas.join('|'), r.tablas_leidas.join('|'), r.llamadas.join('|'), r.total_tablas
  ].map(esc).join(','));
}
fs.writeFileSync(path.join(OUT, 'gii_eventos.csv'), '\uFEFF' + lines.join('\r\n'), 'utf8');

const conEscritura = rows.filter(r => r.tablas_escritas.length > 0).length;
console.log(JSON.stringify({
  eventos: rows.length,
  con_escritura: conEscritura,
  clases: new Set(rows.map(r => r.clase_codigo)).size,
  modulos: new Set(rows.map(r => r.modulo_codigo)).size
}, null, 2));
