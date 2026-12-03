#!/usr/bin/env node
/* ============================================================================
 * GII - Escenarios de regresion del objetivo GESTIONSIGESP
 *
 * Fuente: tickets de Soporte (sigespweb.tickets) y su evidencia en Mantis
 * (gii.incidente, gii.mantis_nota).
 *
 * Genera:
 *   - una funcionalidad GS-FUN-SOPORTE
 *   - un escenario por incidencia unica (agrupa titulos duplicados)
 *   - cobertura del modulo GS-SOPORTE (y del modulo inferido, si aplica)
 *
 * Uso:
 *   node scripts/gii/importar-escenarios-gestionsigesp.js
 *   node scripts/gii/importar-escenarios-gestionsigesp.js --sin-cargar
 * ========================================================================== */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Client } = require('pg');
const { limpiarTexto } = require('./lib/texto');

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
const BASE = arg('db', process.env.DB_NAME || 'db_gestionhoras_sigesp');
const CARGAR = !args.includes('--sin-cargar');
const STAMP = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const SALIDA = path.resolve(
  arg('salida', path.join(__dirname, '..', '..', 'releases', `gii-escenarios-gestionsigesp-${STAMP}`)),
);

const esc = (v) =>
  v === null || v === undefined
    ? 'NULL'
    : `'${limpiarTexto(String(v)).replace(/'/g, "''")}'`;

function normalizar(texto) {
  return limpiarTexto(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function prioridad(p) {
  const n = String(p || '').toUpperCase();
  if (n === 'P1') return 1;
  if (n === 'P2') return 2;
  return 3;
}

/** Modulos del portal que se pueden inferir con terminos fuertes. */
const MODULOS_GS = [
  ['sgh', /\b(sgh|gestion de horas|cronograma|parte de horas|registro de horas)\b/],
  ['cotizaciones', /\b(cotizacion|cotizaciones|tarifa|plantilla de cotizacion)\b/],
  ['gpi', /\b(gpi|proyecto interno|proyectos internos)\b/],
  ['gcd', /\b(gcd|gestion de cambios|versionado|release)\b/],
  ['gii', /\b(gii|gestion de impacto|checklist de impacto)\b/],
  ['agente', /\b(agente ia|chat de ia|asistente virtual)\b/],
  ['ayuda', /\b(ayuda en linea|panel de ayuda)\b/],
  ['mantis', /\b(mantis)\b/],
  ['usuarios', /\b(usuarios del portal|gestion de usuarios)\b/],
  ['permisos', /\b(permisos del portal|roles del portal)\b/],
];

function moduloInferido(texto) {
  const t = normalizar(texto);
  for (const [modulo, re] of MODULOS_GS) {
    if (re.test(t)) return `GS-${modulo.toUpperCase()}`;
  }
  return null;
}

function insertar(tabla, columnas, filas, tamano = 100) {
  if (!filas.length) return '';
  const partes = [];
  for (let i = 0; i < filas.length; i += tamano) {
    const trozo = filas.slice(i, i + tamano);
    partes.push(
      `INSERT INTO gii.${tabla} (${columnas.join(', ')}) VALUES\n` +
        trozo.map((f) => `  (${f.join(', ')})`).join(',\n') +
        ';\n',
    );
  }
  return partes.join('');
}

const truncar = (v, n) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};

async function main() {
  const cliente = new Client({
    host: HOST, port: PORT, user: USER, password: PASSWORD, database: BASE,
  });
  await cliente.connect();

  try {
    const { rows: tickets } = await cliente.query(`
      SELECT t.id, t.number, t.title, t.description, t.priority::text AS prioridad,
             t.state::text AS estado, t.mantis_issue_id, t.created_at,
             t.client_name, t.requester_name,
             i.id AS incidente_id, i.resumen, i.causa_raiz, i.resolucion,
             i.modulo_codigo,
             (SELECT string_agg(left(n.texto, 400), ' | ' ORDER BY n.nota_id)
                FROM gii.mantis_nota n
               WHERE n.mantis_id = t.mantis_issue_id::text) AS notas
        FROM sigespweb.tickets t
        LEFT JOIN LATERAL (
          SELECT x.* FROM gii.incidente x
           WHERE x.mantis_id = t.mantis_issue_id::text OR x.ticket_id = t.id
           ORDER BY (x.mantis_id = t.mantis_issue_id::text) DESC NULLS LAST
           LIMIT 1
        ) i ON true
       ORDER BY t.id
    `);

    // Agrupar por titulo normalizado para no duplicar regresiones.
    const grupos = new Map();
    for (const t of tickets) {
      const clave = normalizar(t.title) || `ticket-${t.id}`;
      if (!grupos.has(clave)) grupos.set(clave, []);
      grupos.get(clave).push(t);
    }

    const escenarios = [];
    for (const [clave, lista] of grupos) {
      const activos = lista.filter((t) => t.estado !== 'cancelado');
      if (!activos.length) continue; // todo cancelado: no es un caso vigente

      const representante = activos
        .slice()
        .sort((a, b) => prioridad(a.prioridad) - prioridad(b.prioridad) || a.id - b.id)[0];
      const ticketsGrupo = lista.map((t) => t.number).join(', ');
      const conMantis = activos.find((t) => t.mantis_issue_id) || representante;

      const titulo = truncar(
        `SOPORTE — ${representante.title}`,
        200,
      );
      const codigo = `GS-ESC-SOP-${String(representante.number).replace(/^INC-\d+-/, '')}`;

      const precondiciones = truncar(
        `Tickets: ${ticketsGrupo}. Cliente: ${representante.client_name || 'no indicado'}. ` +
          `Prioridad: ${representante.prioridad}. Estado: ${representante.estado}.`,
        1000,
      );

      const pasos = truncar(
        [
          `1. Reproducir el escenario reportado en ${ticketsGrupo}.`,
          `2. Descripción del caso: ${representante.description || representante.title}`,
          conMantis.notas
            ? `3. Evidencia Mantis (${conMantis.mantis_issue_id}): ${conMantis.notas}`
            : '',
          `4. Verificar que el flujo de Soporte registra, asigna y cierra el ticket sin errores.`,
        ]
          .filter(Boolean)
          .join(' '),
        2500,
      );

      const resultado = truncar(
        conMantis.resolucion ||
          conMantis.resumen ||
          'El comportamiento reportado no se reproduce y el flujo completa correctamente.',
        1000,
      );

      const textoInferencia = [
        representante.title,
        representante.description,
        conMantis.resumen,
        conMantis.notas,
      ]
        .filter(Boolean)
        .join(' ');
      const moduloExtra = moduloInferido(textoInferencia);

      escenarios.push({
        codigo,
        prioridad: prioridad(representante.prioridad),
        titulo,
        precondiciones,
        pasos,
        resultado,
        moduloExtra,
        tickets: ticketsGrupo,
      });
    }

    const funcionalidad = {
      codigo: 'GS-FUN-SOPORTE',
      modulo: 'GS-SOPORTE',
      nombre: 'Gestión de tickets de Soporte',
      descripcion:
        'Casos de regresión derivados de tickets de Soporte y su evidencia en Mantis',
    };

    const s = [];
    s.push('-- GII - escenarios de regresion de gestionsigesp (Soporte/Mantis)');
    s.push(`-- Generado: ${new Date().toISOString()}`);
    s.push('');
    s.push("SET client_encoding = 'UTF8';");
    s.push('BEGIN;');
    s.push('');
    s.push("DELETE FROM gii.escenario WHERE codigo LIKE 'GS-ESC-%';");
    s.push("DELETE FROM gii.funcionalidad WHERE codigo LIKE 'GS-FUN-%';");
    s.push('');
    s.push(
      insertar(
        'funcionalidad',
        ['codigo', 'modulo_codigo', 'nombre', 'descripcion', 'criticidad', 'activo'],
        [[
          esc(funcionalidad.codigo), esc(funcionalidad.modulo),
          esc(funcionalidad.nombre), esc(funcionalidad.descripcion), esc('alta'), 'true',
        ]],
      ),
    );
    s.push(
      insertar(
        'escenario',
        ['codigo', 'funcionalidad_codigo', 'titulo', 'tipo', 'prioridad',
          'precondiciones', 'pasos', 'resultado_esperado', 'automatizable', 'origen', 'activo'],
        escenarios.map((e) => [
          esc(e.codigo), esc(funcionalidad.codigo), esc(e.titulo), esc('regresion'),
          String(e.prioridad), esc(e.precondiciones), esc(e.pasos), esc(e.resultado),
          'false', esc('soporte'), 'true',
        ]),
      ),
    );

    const cobertura = [];
    for (const e of escenarios) {
      cobertura.push([esc(e.codigo), esc('modulo'), esc('GS-SOPORTE')]);
      if (e.moduloExtra && e.moduloExtra !== 'GS-SOPORTE') {
        cobertura.push([esc(e.codigo), esc('modulo'), esc(e.moduloExtra)]);
      }
    }
    s.push(
      insertar(
        'escenario_cobertura',
        ['escenario_codigo', 'nodo_tipo', 'nodo_codigo'],
        cobertura,
      ),
    );
    s.push('COMMIT;');
    s.push('');

    const sql = s.join('\n');
    fs.mkdirSync(SALIDA, { recursive: true });
    const archivo = path.join(SALIDA, '20_escenarios.sql');
    fs.writeFileSync(archivo, sql, 'utf8');

    const manifest = {
      formato: 'gii-escenarios-gestionsigesp/1',
      generado_en: new Date().toISOString(),
      objetivo: 'GESTIONSIGESP',
      fuente: 'sigespweb.tickets + gii.incidente/gii.mantis_nota',
      tickets: tickets.length,
      grupos: grupos.size,
      escenarios: escenarios.length,
      cobertura: cobertura.length,
      archivo: {
        nombre: '20_escenarios.sql',
        bytes: fs.statSync(archivo).size,
        sha256: crypto.createHash('sha256').update(fs.readFileSync(archivo)).digest('hex'),
      },
    };
    fs.writeFileSync(path.join(SALIDA, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

    console.log(`Tickets      : ${tickets.length}`);
    console.log(`Grupos       : ${grupos.size}`);
    console.log(`Escenarios   : ${escenarios.length}`);
    console.log(`Cobertura    : ${cobertura.length}`);
    console.log(`Paquete      : ${SALIDA}`);

    if (!CARGAR) {
      console.log('Carga omitida (--sin-cargar).');
      return;
    }

    await cliente.query(sql);
    const { rows } = await cliente.query(`
      SELECT
        (SELECT count(*) FROM gii.escenario WHERE codigo LIKE 'GS-ESC-%')::int AS escenarios,
        (SELECT count(*) FROM gii.escenario_cobertura WHERE escenario_codigo LIKE 'GS-ESC-%')::int AS cobertura
    `);
    console.log('Cargado:', rows[0]);
  } finally {
    await cliente.end();
  }
}

main().catch((e) => {
  console.error('Error al importar escenarios:', e.message);
  process.exit(1);
});
