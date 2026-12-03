#!/usr/bin/env node
/* ============================================================================
 * GII - Carga de la extraccion (CSV -> base de extraccion)
 *
 * Ejecuta la cadena completa en la estacion de extraccion:
 *   1. Crea/actualiza el esquema gii (DDL canonico).
 *   2. Limpia las tablas de trabajo (la base de extraccion es desechable).
 *   3. Carga los CSV de los extractores.
 *   4. Ejecuta las transformaciones SQL (eventos, procesos, Mantis, escenarios).
 *   5. Verifica los conteos.
 *
 * Uso:
 *   node scripts/gii/extraer/cargar-extraccion.js
 *   node scripts/gii/extraer/cargar-extraccion.js --destino db_intt_2026 --csv ./ruta
 * ========================================================================== */

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { limpiar } = require('../lib/texto');

require('dotenv').config({ path: path.join(__dirname, '..', '..', '..', '.env') });

const args = process.argv.slice(2);
const arg = (nombre, def) => {
  const i = args.indexOf(`--${nombre}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const HOST = process.env.DB_HOST || '127.0.0.1';
const PORT = parseInt(process.env.DB_PORT || '5434', 10);
const USER = process.env.DB_USER || 'postgres';
const PASSWORD = process.env.DB_PASSWORD || '11786822';
const DESTINO = arg('destino', process.env.SIGESP_EXTRACCION_DB || 'db_intt_2026');
const CSV_DIR = path.resolve(arg('csv', __dirname));
const SQL_DIR = path.join(__dirname, 'sql');
const SCHEMA_SQL = path.resolve(
  arg('schema', path.join(__dirname, '..', '..', '..', 'src', 'migrations', '1970000000000-gii-schema.sql')),
);

/* --------------------------------------------------------------------------
 * Parser CSV
 * -------------------------------------------------------------------------- */

function parseCsv(texto) {
  if (texto.charCodeAt(0) === 0xfeff) texto = texto.slice(1);

  const filas = [];
  let fila = [];
  let campo = '';
  let entreComillas = false;

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];

    if (entreComillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else {
          entreComillas = false;
        }
      } else {
        campo += c;
      }
      continue;
    }

    if (c === '"') {
      entreComillas = true;
    } else if (c === ',') {
      fila.push(campo);
      campo = '';
    } else if (c === '\n') {
      fila.push(campo);
      campo = '';
      if (fila.length > 1 || fila[0] !== '') filas.push(fila);
      fila = [];
    } else if (c !== '\r') {
      campo += c;
    }
  }

  if (campo !== '' || fila.length) {
    fila.push(campo);
    filas.push(fila);
  }

  const encabezado = filas.shift();
  if (!encabezado) return [];
  return filas.map((valores) => {
    const obj = {};
    encabezado.forEach((nombre, i) => {
      obj[nombre.trim()] = valores[i] !== undefined ? valores[i] : '';
    });
    return obj;
  });
}

/* --------------------------------------------------------------------------
 * Tablas a cargar
 * -------------------------------------------------------------------------- */

const CARGA = [
  {
    archivo: 'gii_modulos.csv',
    tabla: 'modulo',
    cols: ['codigo', 'nombre', 'stack', 'criticidad', 'activo'],
    booleanas: ['activo'],
  },
  {
    archivo: 'gii_clases.csv',
    tabla: 'clase',
    cols: ['codigo', 'modulo_codigo', 'nombre', 'tipo', 'archivo_doc', 'confianza'],
  },
  {
    archivo: 'gii_artefactos.csv',
    tabla: 'artefacto',
    cols: ['codigo', 'modulo_codigo', 'tipo', 'referencia', 'descripcion'],
  },
  {
    archivo: 'gii_relaciones.csv',
    tabla: 'relacion',
    cols: ['origen_tipo', 'origen_codigo', 'destino_tipo', 'destino_codigo',
      'tipo_relacion', 'fuente', 'confianza', 'justificacion', 'activo'],
    booleanas: ['activo'],
  },
  {
    archivo: 'gii_eventos.csv',
    tabla: 'stg_evento',
    cols: ['codigo', 'modulo_codigo', 'clase_codigo', 'clase', 'metodo', 'archivo',
      'tablas_escritas', 'tablas_leidas', 'llamadas', 'total_tablas'],
  },
  {
    archivo: 'docs_procesos.csv',
    tabla: 'stg_proceso',
    cols: ['codigo', 'modulo_codigo', 'nombre', 'descripcion', 'controller', 'modelo',
      'doc_origen', 'seccion'],
  },
  {
    archivo: 'docs_proceso_clase.csv',
    tabla: 'stg_proceso_clase',
    cols: ['proceso_codigo', 'clase', 'rol', 'modulo_codigo'],
  },
  {
    archivo: 'mantis_incidentes.csv',
    tabla: 'stg_mantis',
    cols: ['mantis_id', 'proyecto', 'resumen', 'descripcion', 'modulo_codigo',
      'modulo_detectado', 'severidad', 'severidad_mantis', 'estado', 'resolucion',
      'fecha_reporte', 'fecha_cierre', 'reporter', 'handler', 'notas_count', 'archivos_count'],
  },
  {
    archivo: 'mantis_notas.csv',
    tabla: 'mantis_nota',
    cols: ['mantis_id', 'nota_id', 'fecha', 'tipo', 'texto'],
    fechas: ['fecha'],
  },
  {
    archivo: 'mantis_archivos.csv',
    tabla: 'mantis_archivo',
    cols: ['mantis_id', 'modulo', 'clase', 'archivo'],
  },
];

const TRANSFORMACIONES = [
  'eventos.sql',
  'procesos.sql',
  'mantis.sql',
  'escenarios-mantis.sql',
];

/* --------------------------------------------------------------------------
 * Utilidades
 * -------------------------------------------------------------------------- */

function valor(v, col, booleanas, fechas) {
  if (v === undefined || v === null) return null;
  if (v === '') return null;
  if (booleanas && booleanas.includes(col)) {
    return ['true', 't', '1', 'si', 'sí'].includes(String(v).toLowerCase());
  }
  if (fechas && fechas.includes(col)) {
    return String(v).slice(0, 10);
  }
  return limpiar(String(v));
}

async function insertarLote(cliente, tabla, cols, filas, opciones) {
  const tamano = 500;
  let total = 0;

  for (let i = 0; i < filas.length; i += tamano) {
    const trozo = filas.slice(i, i + tamano);
    const parametros = [];
    const grupos = [];
    let n = 1;

    for (const fila of trozo) {
      const marcadores = cols.map((col) => {
        parametros.push(valor(fila[col], col, opciones.booleanas, opciones.fechas));
        return `$${n++}`;
      });
      grupos.push(`(${marcadores.join(', ')})`);
    }

    await cliente.query(
      `INSERT INTO gii.${tabla} (${cols.join(', ')}) VALUES ${grupos.join(', ')}`,
      parametros,
    );
    total += trozo.length;
  }

  return total;
}

async function cargarArchivo(cliente, spec) {
  const ruta = path.join(CSV_DIR, spec.archivo);
  if (!fs.existsSync(ruta)) {
    console.log(`  - ${spec.archivo}: no existe, se omite`);
    return 0;
  }

  const filas = parseCsv(fs.readFileSync(ruta, 'utf8'));
  const insertadas = await insertarLote(cliente, spec.tabla, spec.cols, filas, spec);
  console.log(`  - ${spec.archivo}: ${insertadas} filas -> gii.${spec.tabla}`);
  return insertadas;
}

/* --------------------------------------------------------------------------
 * Principal
 * -------------------------------------------------------------------------- */

async function main() {
  if (!fs.existsSync(SCHEMA_SQL)) {
    throw new Error(`No existe el DDL: ${SCHEMA_SQL}`);
  }

  const cliente = new Client({
    host: HOST, port: PORT, user: USER, password: PASSWORD, database: DESTINO,
  });
  await cliente.connect();

  try {
    console.log(`Base de extraccion: ${DESTINO}`);
    console.log('1. Esquema');
    await cliente.query(fs.readFileSync(SCHEMA_SQL, 'utf8'));

    console.log('2. Limpieza');
    await cliente.query(`
      TRUNCATE
        gii.evento_artefacto,
        gii.evento_llamada,
        gii.evento,
        gii.proceso_clase,
        gii.proceso,
        gii.relacion,
        gii.escenario_cobertura,
        gii.escenario,
        gii.funcionalidad,
        gii.artefacto,
        gii.clase,
        gii.incidente,
        gii.impacto,
        gii.ejecucion,
        gii.mantis_nota,
        gii.mantis_archivo,
        gii.stg_evento,
        gii.stg_proceso,
        gii.stg_proceso_clase,
        gii.stg_mantis,
        gii.modulo
      RESTART IDENTITY CASCADE
    `);

    console.log('3. Catalogos y staging');
    let total = 0;
    for (const spec of CARGA) {
      total += await cargarArchivo(cliente, spec);
    }

    console.log('4. Transformaciones');
    for (const archivo of TRANSFORMACIONES) {
      const ruta = path.join(SQL_DIR, archivo);
      if (!fs.existsSync(ruta)) {
        throw new Error(`Falta la transformacion ${ruta}`);
      }
      await cliente.query(fs.readFileSync(ruta, 'utf8'));
      console.log(`  - ${archivo}: OK`);
    }

    console.log('5. Verificacion');
    const { rows } = await cliente.query(`
      SELECT
        (SELECT count(*) FROM gii.modulo)::int   AS modulos,
        (SELECT count(*) FROM gii.clase)::int    AS clases,
        (SELECT count(*) FROM gii.artefacto)::int AS artefactos,
        (SELECT count(*) FROM gii.relacion)::int AS relaciones,
        (SELECT count(*) FROM gii.proceso)::int  AS procesos,
        (SELECT count(*) FROM gii.evento)::int   AS eventos,
        (SELECT count(*) FROM gii.evento WHERE cardinality(tablas_escritas) > 0)::int AS escrituras,
        (SELECT count(*) FROM gii.evento_llamada)::int AS llamadas,
        (SELECT count(*) FROM gii.incidente)::int AS incidentes,
        (SELECT count(*) FROM gii.escenario)::int AS escenarios
    `);
    console.table(rows[0]);

    if (rows[0].modulos === 0 || rows[0].eventos === 0) {
      throw new Error('El grafo quedo vacio: revise los CSV de entrada');
    }

    console.log('');
    console.log(`Carga completada: ${total} filas de entrada`);
    console.log('Siguiente paso: node scripts/gii/empaquetar-grafo.js');
  } catch (e) {
    console.error('');
    console.error('Error en la carga:', e.message);
    process.exitCode = 1;
  } finally {
    await cliente.end();
  }
}

main();
