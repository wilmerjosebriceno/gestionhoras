#!/usr/bin/env node
/* ============================================================================
 * GII - Empaquetador del grafo para produccion (VPS)
 *
 * Lee el grafo desde la base de extraccion y genera un paquete SQL portable:
 *
 *   gii-release-<fecha>/
 *   ├── 00_LEEME.md
 *   ├── 10_schema.sql      estructura (idempotente)
 *   ├── 20_grafo.sql       datos del grafo (COPY + upsert)
 *   ├── 90_verificar.sql   verificacion con fallo rapido
 *   ├── cargar-grafo.sh    instalacion en el VPS
 *   └── manifest.json      version, conteos y checksums
 *
 * Uso:
 *   node scripts/gii/empaquetar-grafo.js
 *   node scripts/gii/empaquetar-grafo.js --objetivo SIGESP-ERP-V3 --salida dist/gii
 *
 * El paquete NO contiene credenciales ni datos operativos (incidentes,
 * impactos, ejecuciones): esos se sincronizan desde Mantis en el servidor.
 *
 * Normaliza el texto para que sea representable en UTF8 y en LATIN9, porque
 * la base del proyecto puede estar en cualquiera de las dos codificaciones.
 * ========================================================================== */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Client, types } = require('pg');
const { limpiarTexto } = require('./lib/texto');

require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

// Las columnas DATE se tratan como cadena para no desplazar el dia por zona horaria.
types.setTypeParser(1082, (v) => v);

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
const OBJETIVO = arg('objetivo', 'SIGESP-ERP-V3');
const SCHEMA_SQL = path.resolve(
  arg('schema', path.join(__dirname, '..', '..', 'src', 'migrations', '1970000000000-gii-schema.sql')),
);
const PUBLICAR = path.join(__dirname, 'publicar');
const STAMP = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const SALIDA = path.resolve(
  arg('salida', path.join(__dirname, '..', '..', 'releases', `gii-release-${STAMP}`)),
);

/* --------------------------------------------------------------------------
 * Definicion de tablas: columnas exportadas, tipo SQL y estrategia de carga.
 * -------------------------------------------------------------------------- */

const TABLAS = [
  {
    nombre: 'modulo',
    pk: 'codigo',
    objetivo: true,
    cols: [
      ['codigo', 'text'], ['nombre', 'text'], ['descripcion', 'text'],
      ['stack', 'text'], ['criticidad', 'text'], ['dueno', 'text'],
      ['activo', 'boolean'], ['creado_en', 'timestamptz'],
    ],
  },
  {
    nombre: 'clase',
    pk: 'codigo',
    cols: [
      ['codigo', 'text'], ['modulo_codigo', 'text'], ['nombre', 'text'],
      ['tipo', 'text'], ['archivo_doc', 'text'], ['descripcion', 'text'],
      ['confianza', 'text'],
    ],
  },
  {
    nombre: 'funcionalidad',
    pk: 'codigo',
    cols: [
      ['codigo', 'text'], ['modulo_codigo', 'text'], ['nombre', 'text'],
      ['descripcion', 'text'], ['pantalla', 'text'], ['permiso', 'text'],
      ['criticidad', 'text'], ['ayuda_url', 'text'], ['activo', 'boolean'],
    ],
  },
  {
    nombre: 'artefacto',
    pk: 'codigo',
    cols: [
      ['codigo', 'text'], ['modulo_codigo', 'text'], ['clase_codigo', 'text'],
      ['tipo', 'text'], ['referencia', 'text'], ['descripcion', 'text'],
    ],
  },
  {
    nombre: 'proceso',
    pk: 'codigo',
    objetivo: true,
    cols: [
      ['codigo', 'text'], ['modulo_codigo', 'text'], ['nombre', 'text'],
      ['descripcion', 'text'], ['controller', 'text'], ['modelo', 'text'],
      ['doc_origen', 'text'], ['seccion', 'text'],
    ],
  },
  {
    nombre: 'evento',
    pk: 'codigo',
    objetivo: true,
    cols: [
      ['codigo', 'text'], ['modulo_codigo', 'text'], ['clase_codigo', 'text'],
      ['clase', 'text'], ['metodo', 'text'], ['archivo', 'text'],
      ['tablas_escritas', 'text[]'], ['tablas_leidas', 'text[]'],
      ['llamadas', 'text[]'], ['total_tablas', 'integer'],
    ],
  },
  {
    nombre: 'escenario',
    pk: 'codigo',
    cols: [
      ['codigo', 'text'], ['funcionalidad_codigo', 'text'], ['titulo', 'text'],
      ['tipo', 'text'], ['prioridad', 'integer'], ['precondiciones', 'text'],
      ['pasos', 'text'], ['resultado_esperado', 'text'],
      ['automatizable', 'boolean'], ['origen', 'text'], ['activo', 'boolean'],
    ],
  },
  /* Tablas dependientes: se borran y recargan. */
  {
    nombre: 'proceso_clase',
    modo: 'reemplazo',
    cols: [
      ['proceso_codigo', 'text'], ['clase_codigo', 'text'], ['rol', 'text'],
    ],
  },
  {
    nombre: 'evento_artefacto',
    modo: 'reemplazo',
    cols: [
      ['evento_codigo', 'text'], ['artefacto_codigo', 'text'], ['tipo', 'text'],
    ],
  },
  {
    nombre: 'evento_llamada',
    modo: 'reemplazo',
    cols: [
      ['evento_codigo', 'text'], ['destino_codigo', 'text'],
      ['clase_destino', 'text'], ['metodo_destino', 'text'],
    ],
  },
  {
    nombre: 'relacion',
    modo: 'reemplazo',
    objetivo: true,
    cols: [
      ['origen_tipo', 'text'], ['origen_codigo', 'text'],
      ['destino_tipo', 'text'], ['destino_codigo', 'text'],
      ['tipo_relacion', 'text'], ['justificacion', 'text'],
      ['fuente', 'text'], ['confianza', 'text'], ['activo', 'boolean'],
      ['creado_en', 'timestamptz'],
    ],
  },
  {
    nombre: 'escenario_cobertura',
    modo: 'reemplazo',
    cols: [
      ['escenario_codigo', 'text'], ['nodo_tipo', 'text'], ['nodo_codigo', 'text'],
    ],
  },
];

/* --------------------------------------------------------------------------
 * Texto portable (UTF8 y LATIN9) -> lib/texto.js
 * -------------------------------------------------------------------------- */

/* --------------------------------------------------------------------------
 * Formato COPY (texto)
 * -------------------------------------------------------------------------- */

function escapar(s) {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/\t/g, '\\t')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
}

function arreglo(a) {
  return (
    '{' +
    a
      .map((x) => `"${limpiarTexto(String(x)).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`)
      .join(',') +
    '}'
  );
}

function valorCopy(v, tipo) {
  if (v === null || v === undefined) return '\\N';
  if (Array.isArray(v)) return escapar(arreglo(v));
  if (typeof v === 'boolean') return v ? 't' : 'f';
  if (v instanceof Date) return v.toISOString();
  const s = String(v);
  return escapar(tipo === 'text' || tipo === 'text[]' ? limpiarTexto(s) : s);
}

/* --------------------------------------------------------------------------
 * SQL del paquete
 * -------------------------------------------------------------------------- */

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

function bloqueCopia(tabla, filas, destino = `gii.${tabla.nombre}`) {
  const cols = tabla.cols.map(([c]) => c).join(', ');
  const lineas = filas.map((f) => tabla.cols.map(([c, t]) => valorCopy(f[c], t)).join('\t'));
  return [`COPY ${destino} (${cols}) FROM stdin;`, ...lineas, '\\.'].join('\n');
}

function sqlTemporal(tabla) {
  const defs = tabla.cols.map(([c, t]) => `${c} ${t}`).join(', ');
  return `CREATE TEMP TABLE tmp_${tabla.nombre} (${defs}) ON COMMIT DROP;`;
}

function sqlUpsert(tabla) {
  const cols = tabla.cols.map(([c]) => c);
  const destino = tabla.objetivo ? [...cols, 'objetivo_codigo'] : cols;
  const origen = tabla.objetivo
    ? [...cols.map((c) => c), q(OBJETIVO)]
    : cols.map((c) => c);
  const actualiza = cols
    .filter((c) => c !== tabla.pk)
    .map((c) => `${c} = EXCLUDED.${c}`);
  if (tabla.objetivo) actualiza.push('objetivo_codigo = EXCLUDED.objetivo_codigo');

  return [
    `INSERT INTO gii.${tabla.nombre} (${destino.join(', ')})`,
    `SELECT ${origen.join(', ')} FROM tmp_${tabla.nombre}`,
    `ON CONFLICT (${tabla.pk}) DO UPDATE SET`,
    `  ${actualiza.join(',\n  ')};`,
  ].join('\n');
}

function generarSQL(datos) {
  const partes = [];
  partes.push(
    '-- GII - carga del grafo',
    `-- Objetivo: ${OBJETIVO}`,
    `-- Generado: ${new Date().toISOString()}`,
    '--',
    '-- No toca datos operativos: incidencias, impactos y ejecuciones se conservan.',
    '',
    "SET client_encoding = 'UTF8';",
    'SET standard_conforming_strings = on;',
    '',
    'BEGIN;',
    '',
    '-- 1. Limpieza del grafo del objetivo',
    `DELETE FROM gii.relacion WHERE objetivo_codigo = ${q(OBJETIVO)};`,
    `DELETE FROM gii.evento WHERE objetivo_codigo = ${q(OBJETIVO)};`,
    `DELETE FROM gii.proceso_clase WHERE proceso_codigo IN (`,
    `  SELECT codigo FROM gii.proceso WHERE objetivo_codigo = ${q(OBJETIVO)}`,
    ');',
    'DELETE FROM gii.escenario_cobertura WHERE escenario_codigo IN (SELECT codigo FROM gii.escenario);',
    '',
  );

  for (const tabla of TABLAS) {
    const filas = datos[tabla.nombre] || [];
    if (!filas.length) continue;

    if (tabla.modo === 'reemplazo') {
      partes.push(`-- ${tabla.nombre} (${filas.length} filas)`);
      partes.push(bloqueCopia(tabla, filas));
      partes.push('');
      continue;
    }

    partes.push(`-- ${tabla.nombre} (${filas.length} filas)`);
    partes.push(sqlTemporal(tabla));
    partes.push(bloqueCopia(tabla, filas, `tmp_${tabla.nombre}`));
    partes.push(sqlUpsert(tabla));
    partes.push('');
  }

  partes.push('COMMIT;', '');
  return partes.join('\n');
}

/* --------------------------------------------------------------------------
 * Verificacion y loader
 * -------------------------------------------------------------------------- */

function generarVerificacion() {
  const plantilla = fs.readFileSync(path.join(PUBLICAR, 'verificar-grafo.sql'), 'utf8');
  return plantilla.replace(/__OBJETIVO__/g, OBJETIVO);
}

function generarLoader() {
  return fs.readFileSync(path.join(PUBLICAR, 'cargar-grafo.sh'), 'utf8');
}

function generarLeeme(filas, tamano) {
  const conteo = Object.entries(filas)
    .filter(([, n]) => n > 0)
    .map(([t, n]) => `| \`${t}\` | ${n} |`)
    .join('\n');

  return `# Paquete GII - ${OBJETIVO}

Generado: ${new Date().toISOString()}
Origen: \`${ORIGEN}\`
Tamano de los datos: ${(tamano / 1024 / 1024).toFixed(1)} MB (sin comprimir)

## Contenido

| Archivo | Uso |
|---|---|
| \`10_schema.sql\` | estructura del esquema \`gii\` (idempotente) |
| \`20_grafo.sql\` | datos del grafo (COPY + upsert transaccional) |
| \`90_verificar.sql\` | verificacion con fallo rapido |
| \`cargar-grafo.sh\` | ejecuta los tres pasos anteriores |
| \`manifest.json\` | conteos y checksums |

## Filas incluidas

| Tabla | Filas |
|---|---|
${conteo}

## Instalacion en el VPS

\`\`\`bash
# 1. Copiar el paquete al servidor
scp -r gii-release-* usuario@vps:/tmp/

# 2. Definir la conexion (sin guardar credenciales en el paquete)
export PGHOST=127.0.0.1
export PGPORT=5432
export PGDATABASE=db_gestionhoras_sigesp
export PGUSER=gii_deploy
export PGPASSWORD='***'

# 3. Cargar
cd /tmp/gii-release-*
bash cargar-grafo.sh
\`\`\`

## Que NO incluye

- Credenciales.
- Incidencias, impactos y ejecuciones: son datos operativos y se sincronizan
  desde Mantis en el servidor.
- Tablas \`stg_*\`: solo se usan en la estacion de extraccion.

## Requisitos

- PostgreSQL 12 o superior.
- El usuario debe poder crear objetos en el esquema \`gii\` (o ser su dueno).
- Codificacion destino UTF8 o LATIN9 (el texto ya viene normalizado).
`;
}

/* --------------------------------------------------------------------------
 * Extraccion
 * -------------------------------------------------------------------------- */

async function leerTabla(cliente, tabla) {
  const cols = tabla.cols.map(([c]) => c).join(', ');
  const { rows } = await cliente.query(`SELECT ${cols} FROM gii.${tabla.nombre}`);
  return rows;
}

function sha256(archivo) {
  return crypto.createHash('sha256').update(fs.readFileSync(archivo)).digest('hex');
}

async function main() {
  if (!fs.existsSync(SCHEMA_SQL)) {
    throw new Error(`No existe el DDL: ${SCHEMA_SQL}`);
  }

  const cliente = new Client({
    host: HOST, port: PORT, user: USER, password: PASSWORD, database: ORIGEN,
  });
  await cliente.connect();

  try {
    const { rows: obj } = await cliente.query(
      'SELECT codigo FROM gii.objetivo WHERE codigo = $1',
      [OBJETIVO],
    );
    if (!obj.length) {
      throw new Error(`El objetivo ${OBJETIVO} no existe en gii.objetivo`);
    }

    console.log(`Origen : ${ORIGEN} (gii)`);
    console.log(`Objetivo: ${OBJETIVO}`);
    console.log('');

    const datos = {};
    const filas = {};
    for (const tabla of TABLAS) {
      datos[tabla.nombre] = await leerTabla(cliente, tabla);
      filas[tabla.nombre] = datos[tabla.nombre].length;
      console.log(`  - ${tabla.nombre}: ${filas[tabla.nombre]} filas`);
    }

    fs.mkdirSync(SALIDA, { recursive: true });

    const schema = fs.readFileSync(SCHEMA_SQL, 'utf8');
    fs.writeFileSync(path.join(SALIDA, '10_schema.sql'), schema, 'utf8');

    const grafo = generarSQL(datos);
    fs.writeFileSync(path.join(SALIDA, '20_grafo.sql'), grafo, 'utf8');

    fs.writeFileSync(path.join(SALIDA, '90_verificar.sql'), generarVerificacion(), 'utf8');
    fs.writeFileSync(path.join(SALIDA, 'cargar-grafo.sh'), generarLoader(), 'utf8');

    const tamano = fs.statSync(path.join(SALIDA, '20_grafo.sql')).size;
    fs.writeFileSync(path.join(SALIDA, '00_LEEME.md'), generarLeeme(filas, tamano), 'utf8');

    const archivos = ['10_schema.sql', '20_grafo.sql', '90_verificar.sql', 'cargar-grafo.sh', '00_LEEME.md'];
    const manifest = {
      formato: 'gii-grafo/1',
      generado_en: new Date().toISOString(),
      origen: { base: ORIGEN, host: HOST, puerto: PORT },
      objetivo: OBJETIVO,
      filas,
      archivos: Object.fromEntries(
        archivos.map((a) => {
          const p = path.join(SALIDA, a);
          return [a, { bytes: fs.statSync(p).size, sha256: sha256(p) }];
        }),
      ),
      requisitos: {
        postgres: '>=12',
        codificaciones: ['UTF8', 'LATIN9'],
        permisos: 'crear objetos en el esquema gii',
      },
    };
    fs.writeFileSync(
      path.join(SALIDA, 'manifest.json'),
      JSON.stringify(manifest, null, 2),
      'utf8',
    );

    console.log('');
    console.log(`Paquete generado: ${SALIDA}`);
    console.log(`20_grafo.sql: ${(tamano / 1024 / 1024).toFixed(1)} MB`);
    console.log('Siguiente paso: transferir la carpeta al VPS y ejecutar cargar-grafo.sh');
  } finally {
    await cliente.end();
  }
}

main().catch((e) => {
  console.error('Error al empaquetar el grafo:', e.message);
  process.exit(1);
});
