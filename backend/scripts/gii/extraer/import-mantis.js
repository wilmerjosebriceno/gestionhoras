/**
 * Importa incidencias de MantisBT a CSV compatibles con GII.
 *
 * Variables de entorno:
 *   MANTIS_BASE_URL   ej: http://host/mantis
 *   MANTIS_API_TOKEN  token de API
 *   MANTIS_PROJECTS   ids separados por coma (default: 174,363,114,369)
 *
 * Salida:
 *   mantis_incidentes.csv
 *   mantis_notas.csv
 *   mantis_archivos.csv
 *   mantis_resumen.json
 */

const fs = require('fs');
const path = require('path');
const OUT = __dirname;

const BASE = (process.env.MANTIS_BASE_URL || '').replace(/\/+$/, '');
const TOKEN = process.env.MANTIS_API_TOKEN || '';
const PROJECTS = (process.env.MANTIS_PROJECTS || '174,363,114,369').split(',').map(s => s.trim());

if (!BASE || !TOKEN) {
  console.error('Faltan MANTIS_BASE_URL o MANTIS_API_TOKEN');
  process.exit(1);
}

const API = `${BASE}/api/rest`;
const HEADERS = { Authorization: TOKEN, Accept: 'application/json' };

const MODULOS = ['SCG','SPG','SPI','SCB','CXP','SOC','SOL','SIV','SBN','STB','SNO','SRH','SVT','SPR','SFV','SSS','CFG','RPC','APR','SIGESP','SEP'];
const SINONIMOS = { SEP: 'SOL', INT: null, INTT: null, ERP: null };

const SEV = {
  block: 'alta', crash: 'alta', major: 'alta', minor: 'media',
  tweak: 'baja', text: 'baja', trivial: 'baja', feature: 'baja'
};

const esc = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function writeCsv(name, rows, headers) {
  const out = [headers.join(',')].concat(rows.map(r => headers.map(h => esc(r[h])).join(',')));
  fs.writeFileSync(path.join(OUT, name), '\uFEFF' + out.join('\r\n'), 'utf8');
  console.log(`OK ${name} (${rows.length})`);
}

async function getJson(url, intento = 1) {
  try {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
    return await res.json();
  } catch (e) {
    if (intento < 3) {
      await new Promise(r => setTimeout(r, 1500 * intento));
      return getJson(url, intento + 1);
    }
    throw e;
  }
}

async function fetchAll(projectId) {
  const all = [];
  let page = 1;
  const size = 500;
  while (true) {
    const url = `${API}/issues?project_id=${projectId}&page_size=${size}&page=${page}`;
    const json = await getJson(url);
    const list = json.issues || [];
    all.push(...list);
    process.stdout.write(`  proyecto ${projectId} pagina ${page}: +${list.length}\r`);
    if (list.length < size) break;
    page++;
    if (page > 40) break;
  }
  return all;
}

function fecha(iso) {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function moduloDeResumen(summary) {
  if (!summary) return null;
  const s = summary.trim();
  // [INC-2026-000048] Retenciones ...
  const inc = s.match(/\[INC-[^\]]+\]\s*(.+)/i);
  const txt = inc ? inc[1] : s;
  const m = txt.match(/^([A-Z]{2,6})\b/);
  if (!m) return null;
  const code = m[1].toUpperCase();
  if (SINONIMOS[code] !== undefined) return SINONIMOS[code];
  return MODULOS.includes(code) ? code : null;
}

function modulosYArchivos(texto) {
  const mods = new Set();
  const archivos = new Set();
  if (!texto) return { mods: [], archivos: [] };
  const re = /(?:^|[\\/])php[\\/]models[\\/]([a-z0-9_]+)[\\/]([A-Za-z0-9_\-\.]+\.php)/gi;
  let m;
  while ((m = re.exec(texto)) !== null) {
    mods.add(m[1].toLowerCase());
    archivos.add(`${m[1].toLowerCase()}/${m[2]}`);
  }
  // rutas sin prefijo php/models:  models/cxp/X.php
  const re2 = /models[\\/]([a-z0-9_]+)[\\/]([A-Za-z0-9_\-\.]+\.php)/gi;
  while ((m = re2.exec(texto)) !== null) {
    mods.add(m[1].toLowerCase());
    archivos.add(`${m[1].toLowerCase()}/${m[2]}`);
  }
  return { mods: [...mods], archivos: [...archivos] };
}

(async () => {
  const incidencias = [];
  const notas = [];
  const archivos = [];
  const stats = { proyectos: {}, total: 0, con_modulo: 0, con_archivos: 0 };

  for (const pid of PROJECTS) {
    console.log(`\nDescargando proyecto ${pid}...`);
    const issues = await fetchAll(pid);
    stats.proyectos[pid] = issues.length;
    stats.total += issues.length;

    for (const it of issues) {
      const modResumen = moduloDeResumen(it.summary);
      const textoNotas = (it.notes || []).map(n => n.text || '').join('\n');
      const textoTotal = [it.description || '', textoNotas].join('\n');
      const { mods, archivos: files } = modulosYArchivos(textoTotal);

      const modulo = modResumen || (mods.length === 1 ? mods[0].toUpperCase() : null);
      if (modulo) stats.con_modulo++;
      if (files.length) stats.con_archivos++;

      const estado = it.status?.name || '';
      const cerrado = ['closed', 'resolved'].includes(estado);

      incidencias.push({
        mantis_id: it.id,
        proyecto: it.project?.name || '',
        resumen: it.summary || '',
        descripcion: (it.description || '').replace(/\r?\n/g, ' ').slice(0, 4000),
        modulo_codigo: modulo ? 'MOD-' + modulo : '',
        modulo_detectado: mods.join('|'),
        severidad: SEV[it.severity?.name] || 'media',
        severidad_mantis: it.severity?.name || '',
        estado,
        resolucion: it.resolution?.name || '',
        fecha_reporte: fecha(it.created_at),
        fecha_cierre: cerrado ? fecha(it.updated_at) : '',
        reporter: it.reporter?.real_name || it.reporter?.name || '',
        handler: it.handler?.real_name || it.handler?.name || '',
        notas_count: (it.notes || []).length,
        archivos_count: files.length
      });

      for (const n of it.notes || []) {
        notas.push({
          mantis_id: it.id,
          nota_id: n.id,
          fecha: fecha(n.created_at),
          tipo: n.type || '',
          texto: (n.text || '').replace(/\r?\n/g, ' ').slice(0, 4000)
        });
      }

      for (const f of files) {
        const [mod, file] = f.split('/');
        archivos.push({
          mantis_id: it.id,
          modulo: mod,
          clase: file.replace(/\.php$/i, ''),
          archivo: f
        });
      }
    }
  }

  writeCsv('mantis_incidentes.csv', incidencias,
    ['mantis_id','proyecto','resumen','descripcion','modulo_codigo','modulo_detectado','severidad','severidad_mantis','estado','resolucion','fecha_reporte','fecha_cierre','reporter','handler','notas_count','archivos_count']);
  writeCsv('mantis_notas.csv', notas, ['mantis_id','nota_id','fecha','tipo','texto']);
  writeCsv('mantis_archivos.csv', archivos, ['mantis_id','modulo','clase','archivo']);

  const resumen = {
    base: BASE,
    proyectos: stats.proyectos,
    total_incidencias: stats.total,
    con_modulo_detectado: stats.con_modulo,
    con_archivos_detectados: stats.con_archivos,
    notas: notas.length,
    archivos: archivos.length,
    por_modulo: incidencias.reduce((a, i) => {
      const k = i.modulo_codigo || 'SIN_MODULO';
      a[k] = (a[k] || 0) + 1;
      return a;
    }, {})
  };
  fs.writeFileSync(path.join(OUT, 'mantis_resumen.json'), JSON.stringify(resumen, null, 2), 'utf8');
  console.log('\n' + JSON.stringify(resumen, null, 2));
})().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
