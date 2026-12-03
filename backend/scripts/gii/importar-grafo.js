/* ============================================================================
 * GII - Importador del grafo
 *
 * Copia el grafo de conocimiento desde la base de extraccion (db_intt_2026)
 * hacia la base del proyecto (db_gestionhoras_sigesp), esquema `gii`.
 *
 * Uso:
 *   node scripts/gii/importar-grafo.js
 *   node scripts/gii/importar-grafo.js --origen db_intt_2026 --destino db_gestionhoras_sigesp
 *
 * SOLO DESARROLLO: requiere que origen y destino sean accesibles desde la misma
 * maquina. Para produccion (VPS) use empaquetar-grafo.js y cargar-grafo.sh.
 *
 * Por que existe: la base del proyecto esta en LATIN9 y el grafo contiene
 * caracteres tipograficos (guion largo, comillas curvas, flechas) que no
 * existen en esa codificacion. Copiar el dump falla; este importador normaliza
 * el texto antes de insertar. Ademas es repetible en cada release del ERP.
 * ========================================================================== */

const path = require('path');
const { Client } = require('pg');

require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const args = process.argv.slice(2);
const arg = (nombre, def) => {
  const i = args.indexOf(`--${nombre}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const HOST = process.env.DB_HOST || '127.0.0.1';
const PORT = parseInt(process.env.DB_PORT || '5434', 10);
const USER = process.env.DB_USER || 'postgres';
const PASSWORD = process.env.DB_PASSWORD || '11786822';

const ORIGEN = arg('origen', 'db_intt_2026');
const DESTINO = arg('destino', process.env.DB_NAME || 'db_gestionhoras_sigesp');
const OBJETIVO = arg('objetivo', 'SIGESP-ERP-V3');

/**
 * Tablas en orden de dependencia. `regla` y `objetivo` no se copian:
 * son semilla del DDL.
 */
const TABLAS = [
  'modulo',
  'clase',
  'funcionalidad',
  'artefacto',
  'relacion',
  'proceso',
  'proceso_clase',
  'evento',
  'evento_artefacto',
  'evento_llamada',
  'escenario',
  'escenario_cobertura',
  'incidente',
  'impacto',
  'ejecucion',
  'mantis_nota',
  'mantis_archivo',
  'stg_evento',
  'stg_proceso',
  'stg_proceso_clase',
  'stg_mantis',
];

/** Caracteres tipograficos -> equivalentes representables en LATIN9. */
const REEMPLAZOS = {
  '\u2014': '-', '\u2013': '-', '\u2012': '-', '\u2015': '-',
  '\u201c': '"', '\u201d': '"', '\u2018': "'", '\u2019': "'",
  '\u2026': '...', '\u2192': '->', '\u2190': '<-', '\u21d2': '=>',
  '\u2194': '<->', '\u2022': '-', '\u00b7': '-',
  '\u2265': '>=', '\u2264': '<=', '\u2260': '!=',
  '\u2713': 'OK', '\u2714': 'OK', '\u2717': 'X', '\u2718': 'X',
  '\u20ac': 'EUR', '\u2122': '', '\u00ae': '', '\u00a9': '',
  '\u00a0': ' ',
};

function limpiarTexto(valor) {
  return valor
    .replace(/\u0000/g, '')
    .replace(/[\u2010-\u2015\u2018-\u201f\u2026\u2190-\u21ff\u2022\u00b7\u2264\u2265\u2260\u2713\u2714\u2717\u2718\u20ac\u2122\u00ae\u00a9]/g,
      (c) => (REEMPLAZOS[c] !== undefined ? REEMPLAZOS[c] : '?'))
    .replace(/[^\u0000-\u00ff]/g, '?');
}

function limpiar(valor) {
  if (typeof valor === 'string') return limpiarTexto(valor);
  if (Array.isArray(valor)) return valor.map(limpiar);
  return valor;
}

async function columnas(cliente, tabla) {
  const { rows } = await cliente.query(
    `SELECT column_name
       FROM information_schema.columns
      WHERE table_schema = 'gii' AND table_name = $1
      ORDER BY ordinal_position`,
    [tabla],
  );
  return rows.map((r) => r.column_name);
}

async function existeTabla(cliente, tabla) {
  const { rows } = await cliente.query(
    `SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'gii' AND table_name = $1 AND table_type = 'BASE TABLE'`,
    [tabla],
  );
  return rows.length > 0;
}

async function importarTabla(origen, destino, tabla) {
  if (!(await existeTabla(origen, tabla))) {
    console.log(`  - ${tabla}: no existe en origen, se omite`);
    return 0;
  }

  const colsOrigen = await columnas(origen, tabla);
  const colsDestino = await columnas(destino, tabla);
  const comun = colsOrigen.filter((c) => colsDestino.includes(c));
  if (!comun.length) {
    console.log(`  - ${tabla}: sin columnas comunes, se omite`);
    return 0;
  }

  const { rows } = await origen.query(`SELECT ${comun.join(', ')} FROM gii.${tabla}`);
  if (!rows.length) {
    console.log(`  - ${tabla}: 0 filas`);
    return 0;
  }

  const lote = 500;
  for (let i = 0; i < rows.length; i += lote) {
    const trozo = rows.slice(i, i + lote);
    const valores = [];
    const grupos = [];
    let n = 1;
    for (const fila of trozo) {
      const marcadores = comun.map(() => `$${n++}`);
      grupos.push(`(${marcadores.join(', ')})`);
      for (const c of comun) valores.push(limpiar(fila[c]));
    }
    await destino.query(
      `INSERT INTO gii.${tabla} (${comun.join(', ')}) VALUES ${grupos.join(', ')}`,
      valores,
    );
  }

  // Reajustar secuencias de columnas identity.
  const { rows: ids } = await destino.query(
    `SELECT column_name FROM information_schema.columns
      WHERE table_schema='gii' AND table_name=$1 AND column_default LIKE 'nextval%'`,
    [tabla],
  );
  for (const { column_name } of ids) {
    await destino.query(
      `SELECT setval(pg_get_serial_sequence('gii.${tabla}', $1),
              COALESCE((SELECT max(${column_name}) FROM gii.${tabla}), 1))`,
      [column_name],
    );
  }

  console.log(`  - ${tabla}: ${rows.length} filas`);
  return rows.length;
}

async function main() {
  const comun = { host: HOST, port: PORT, user: USER, password: PASSWORD };
  const origen = new Client({ ...comun, database: ORIGEN });
  const destino = new Client({ ...comun, database: DESTINO });

  await origen.connect();
  await destino.connect();

  console.log(`Origen : ${ORIGEN} (gii)`);
  console.log(`Destino: ${DESTINO} (gii, objetivo ${OBJETIVO})`);
  console.log('');

  const { rows: enc } = await destino.query(
    'SELECT pg_encoding_to_char(encoding) AS enc FROM pg_database WHERE datname = current_database()',
  );
  if (enc[0].enc !== 'UTF8') {
    console.log(`Codificacion destino: ${enc[0].enc} (se normalizan caracteres)`);
    console.log('');
  }

  await destino.query('BEGIN');
  try {
    // Limpiar solo las tablas que se van a copiar (calificadas con el esquema).
    const lista = TABLAS.map((t) => `gii.${t}`).join(', ');
    await destino.query(`TRUNCATE ${lista} RESTART IDENTITY CASCADE`);

    let total = 0;
    for (const tabla of TABLAS) {
      total += await importarTabla(origen, destino, tabla);
    }

    // Marcar el objetivo de todas las filas importadas.
    await destino.query(
      `UPDATE gii.modulo   SET objetivo_codigo = $1 WHERE objetivo_codigo IS NULL`,
      [OBJETIVO],
    );

    await destino.query('COMMIT');
    console.log('');
    console.log(`Total importado: ${total} filas`);
  } catch (e) {
    await destino.query('ROLLBACK');
    throw e;
  } finally {
    await origen.end();
    await destino.end();
  }
}

main().catch((e) => {
  console.error('Error en la importacion:', e.message);
  process.exit(1);
});
