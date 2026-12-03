/**
 * Genera el catalogo de tablas reales del ERP (tablas_bd.txt).
 *
 * Los extractores filtran las tablas encontradas en el codigo PHP contra este
 * catalogo, para no confundir nombres de variables con tablas existentes.
 *
 * Variables:
 *   DB_HOST, DB_PORT, DB_USER, DB_PASSWORD  conexion PostgreSQL
 *   SIGESP_DB        base del ERP (default: db_intt_2026)
 *   SIGESP_SCHEMA    esquema del ERP (default: public)
 *
 * Salida: tablas_bd.txt en esta carpeta.
 */

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

require('dotenv').config({ path: path.join(__dirname, '..', '..', '..', '.env') });

const HOST = process.env.DB_HOST || '127.0.0.1';
const PORT = parseInt(process.env.DB_PORT || '5434', 10);
const USER = process.env.DB_USER || 'postgres';
const PASSWORD = process.env.DB_PASSWORD || '11786822';
const BASE = process.env.SIGESP_DB || 'db_intt_2026';
const ESQUEMA = process.env.SIGESP_SCHEMA || 'public';

async function main() {
  const cliente = new Client({
    host: HOST, port: PORT, user: USER, password: PASSWORD, database: BASE,
  });
  await cliente.connect();
  try {
    const { rows } = await cliente.query(
      `SELECT table_name
         FROM information_schema.tables
        WHERE table_schema = $1 AND table_type = 'BASE TABLE'
        ORDER BY table_name`,
      [ESQUEMA],
    );
    const tablas = rows.map((r) => r.table_name.toLowerCase());
    fs.writeFileSync(
      path.join(__dirname, 'tablas_bd.txt'),
      tablas.join('\n') + '\n',
      'utf8',
    );
    console.log(`Catalogo: ${tablas.length} tablas de ${BASE}.${ESQUEMA}`);
  } finally {
    await cliente.end();
  }
}

main().catch((e) => {
  console.error('Error al generar el catalogo:', e.message);
  process.exit(1);
});
