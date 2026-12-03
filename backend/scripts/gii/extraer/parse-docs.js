/**
 * Extrae procesos, clases y relaciones desde la documentación .md de SIGESP.
 * Entrada: C:/xampp/htdocs/SigespERPv3/documentos
 * Salida:  docs_procesos.csv, docs_proceso_clase.csv, docs_relaciones.csv, docs_clases.csv
 */

const fs = require('fs');
const path = require('path');

const DOCS = process.env.SIGESP_DOCS || 'C:/xampp/htdocs/SigespERPv3/documentos';
const OUT = __dirname;

const CARPETAS = {
  '01_SCG': 'scg', '02_SPG': 'spg', '03_SPI': 'spi', '04_SEP': 'sol',
  '05_SOC': 'soc', '06_CXP': 'cxp', '07_SCB': 'scb', '08_SNO': 'sno',
  '09_SIV': 'siv', '10_SVT': 'svt', '11_STB': 'stb', '12_SBN': 'sbn',
  '13_SPR': 'spr', '14_SRH': 'srh', '15_SFV': 'sfv', '16_SSS': 'sss',
  '17_RPC': 'rpc'
};

const esc = v => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const writeCsv = (name, rows, headers) => {
  const out = [headers.join(',')].concat(rows.map(r => headers.map(h => esc(r[h])).join(',')));
  fs.writeFileSync(path.join(OUT, name), '\uFEFF' + out.join('\r\n'), 'utf8');
  console.log(`OK ${name} (${rows.length})`);
};

const clean = s => s.replace(/`/g, '').replace(/\*\*/g, '').replace(/<br\s*\/?>/gi, ' ')
  .replace(/\s+/g, ' ').trim();

const tokens = cell => {
  const out = [];
  const re = /`([^`]+)`/g;
  let m;
  while ((m = re.exec(cell)) !== null) out.push(clean(m[1]));
  return out;
};

const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');

// ------------------------------------------------------------
// 1. Procesos desde las tablas de Controllers
// ------------------------------------------------------------
const procesos = [];
const procesoClase = [];
const vistos = new Set();

for (const [carpeta, mod] of Object.entries(CARPETAS)) {
  const dir = path.join(DOCS, carpeta);
  if (!fs.existsSync(dir)) continue;

  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.md'))) {
    const full = path.join(dir, file);
    const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
    let seccion = '';

    for (const line of lines) {
      const h = line.match(/^#{1,4}\s+(.*)$/);
      if (h) { seccion = clean(h[1]); continue; }

      if (!line.startsWith('|')) continue;
      const cols = line.split('|').slice(1, -1).map(c => c.trim());
      if (cols.length < 2) continue;
      if (/^-+$/.test(cols[0].replace(/[:\s]/g, ''))) continue;

      const esController = /controller|controlador/i.test(cols[0]) || /controller|controlador/i.test(seccion);
      if (!esController) continue;

      const toks = tokens(cols[0]);
      if (toks.length === 0) continue;

      const descripcion = clean(cols[1] || '');
      const modeloCell = cols.slice(2).join(' ');
      const modelos = tokens(modeloCell);
      if (descripcion.length < 3) continue;

      for (const t of toks) {
        // Ignorar la celda de cabecera y pseudocódigo
        if (/^(Controller|Controlador)$/i.test(t)) continue;
        if (/^[+\-]/.test(t)) continue;
        if (!/Controller|Controlador/i.test(t) && toks.length > 1) continue;

        const clave = `${mod}|${norm(descripcion)}|${norm(t)}`;
        if (vistos.has(clave)) continue;
        vistos.add(clave);

        const idx = procesos.filter(p => p.modulo_codigo === 'MOD-' + mod.toUpperCase()).length + 1;
        const codigo = `PROC-${mod.toUpperCase()}-${String(idx).padStart(3, '0')}`;

        procesos.push({
          codigo,
          modulo_codigo: 'MOD-' + mod.toUpperCase(),
          nombre: descripcion.slice(0, 160),
          descripcion: descripcion,
          controller: t,
          modelo: modelos.join(', '),
          doc_origen: `${carpeta}/${file}`,
          seccion
        });

        for (const m of modelos) {
          procesoClase.push({ proceso_codigo: codigo, clase: m, rol: 'modelo', modulo_codigo: 'MOD-' + mod.toUpperCase() });
        }
        procesoClase.push({ proceso_codigo: codigo, clase: t, rol: 'controller', modulo_codigo: 'MOD-' + mod.toUpperCase() });
      }
    }
  }
}

// ------------------------------------------------------------
// 2. Relaciones de diagramas Mermaid (clase --> clase / tabla)
// ------------------------------------------------------------
const relaciones = [];
const clasesDoc = [];
for (const [carpeta, mod] of Object.entries(CARPETAS)) {
  const dir = path.join(DOCS, carpeta);
  if (!fs.existsSync(dir)) continue;

  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.md'))) {
    const full = path.join(dir, file);
    const txt = fs.readFileSync(full, 'utf8');
    if (!/classDiagram/.test(txt)) continue;

    const classRe = /^\s*class\s+([A-Za-z_]\w*)\s*(?:\{([\s\S]*?)\n\s*\})?/gm;
    let cm;
    while ((cm = classRe.exec(txt)) !== null) {
      const nombre = cm[1];
      const metodos = [];
      if (cm[2]) {
        const mr = /^\s*([+\-#~])\s*([A-Za-z_]\w*)\s*\(/gm;
        let mm;
        while ((mm = mr.exec(cm[2])) !== null) metodos.push(mm[2]);
      }
      clasesDoc.push({ modulo_codigo: 'MOD-' + mod.toUpperCase(), clase: nombre, metodos: metodos.join('|'), doc: `${carpeta}/${file}` });
    }

    const relRe = /^\s*([A-Za-z_]\w*)\s*(?:-->|\.\.>|--\|>|o--|-->)\s*([A-Za-z_]\w*)\s*(?::\s*(.+))?$/gm;
    let rm;
    while ((rm = relRe.exec(txt)) !== null) {
      if (rm[1] === rm[2]) continue;
      relaciones.push({
        modulo_codigo: 'MOD-' + mod.toUpperCase(),
        origen: rm[1],
        destino: rm[2],
        etiqueta: clean(rm[3] || ''),
        doc: `${carpeta}/${file}`
      });
    }
  }
}

writeCsv('docs_procesos.csv', procesos, ['codigo', 'modulo_codigo', 'nombre', 'descripcion', 'controller', 'modelo', 'doc_origen', 'seccion']);
writeCsv('docs_proceso_clase.csv', procesoClase, ['proceso_codigo', 'clase', 'rol', 'modulo_codigo']);
writeCsv('docs_clases.csv', clasesDoc, ['modulo_codigo', 'clase', 'metodos', 'doc']);
writeCsv('docs_relaciones.csv', relaciones, ['modulo_codigo', 'origen', 'destino', 'etiqueta', 'doc']);

console.log(JSON.stringify({
  procesos: procesos.length,
  proceso_clase: procesoClase.length,
  clases_doc: clasesDoc.length,
  relaciones_doc: relaciones.length,
  por_modulo: procesos.reduce((a, p) => { a[p.modulo_codigo] = (a[p.modulo_codigo] || 0) + 1; return a; }, {})
}, null, 2));
