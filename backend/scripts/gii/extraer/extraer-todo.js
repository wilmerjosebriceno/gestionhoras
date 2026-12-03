/**
 * Ejecuta la cadena completa de extraccion del ERP SIGESP.
 *
 * Orden:
 *   1. catalogo-tablas.js  -> tablas_bd.txt (tablas reales del ERP)
 *   2. scan-sigesp.js      -> archivos.csv, tablas.csv, tablas_compartidas.csv
 *   3. build-graph.js      -> gii_modulos.csv, gii_clases.csv, gii_artefactos.csv, gii_relaciones.csv
 *   4. extract-events.js   -> gii_eventos.csv
 *   5. parse-docs.js       -> docs_procesos.csv, docs_proceso_clase.csv, docs_clases.csv
 *   6. import-mantis.js    -> mantis_incidentes.csv, mantis_notas.csv, mantis_archivos.csv
 *                             (solo si MANTIS_API_TOKEN esta definido)
 *
 * Variables:
 *   SIGESP_ROOT    ruta del backend PHP del ERP
 *   SIGESP_DOCS    ruta de la documentacion .md del ERP
 *   MANTIS_BASE_URL, MANTIS_API_TOKEN, MANTIS_PROJECTS
 *
 * Uso:
 *   node scripts/gii/extraer/extraer-todo.js
 */

const path = require('path');
const { execFileSync } = require('child_process');

const PASOS = [
  'catalogo-tablas.js',
  'scan-sigesp.js',
  'build-graph.js',
  'extract-events.js',
  'parse-docs.js',
];

function ejecutar(script) {
  console.log('');
  console.log(`=== ${script} ===`);
  execFileSync(process.execPath, [path.join(__dirname, script)], {
    cwd: __dirname,
    stdio: 'inherit',
    env: process.env,
  });
}

function main() {
  for (const paso of PASOS) ejecutar(paso);

  if (process.env.MANTIS_API_TOKEN) {
    ejecutar('import-mantis.js');
  } else {
    console.log('');
    console.log('Mantis: omitido (defina MANTIS_API_TOKEN para importar incidencias).');
  }

  console.log('');
  console.log('Extraccion completada. CSV generados en:');
  console.log(`  ${__dirname}`);
}

try {
  main();
} catch (e) {
  console.error('Error en la extraccion:', e.message);
  process.exit(1);
}
