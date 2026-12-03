#!/usr/bin/env node
/* ============================================================================
 * GII - Extractor del grafo de gestionsigesp (segundo objetivo)
 *
 * Analiza el backend NestJS y el frontend Angular, construye el grafo de
 * conocimiento y:
 *   1. genera un paquete SQL portable en releases/
 *   2. lo carga en la base del proyecto (objetivo GESTIONSIGESP)
 *
 * Uso:
 *   node scripts/gii/extraer-gestionsigesp.js
 *   node scripts/gii/extraer-gestionsigesp.js --sin-cargar
 *   node scripts/gii/extraer-gestionsigesp.js --backend <ruta> --frontend <ruta>
 * ========================================================================== */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Client } = require('pg');
const ts = require('typescript');
const { limpiarTexto } = require('./lib/texto');

require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const args = process.argv.slice(2);
const arg = (nombre, def) => {
  const i = args.indexOf(`--${nombre}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const RAIZ = path.join(__dirname, '..', '..', '..');
const BACKEND = path.resolve(arg('backend', path.join(RAIZ, 'backend', 'src')));
const FRONTEND = path.resolve(arg('frontend', path.join(RAIZ, 'frontend', 'src', 'app')));
const OBJETIVO = 'GESTIONSIGESP';
const STAMP = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const SALIDA = path.resolve(
  arg('salida', path.join(__dirname, '..', '..', 'releases', `gii-gestionsigesp-${STAMP}`)),
);
const CARGAR = !args.includes('--sin-cargar');

const HOST = process.env.DB_HOST || '127.0.0.1';
const PORT = parseInt(process.env.DB_PORT || '5434', 10);
const USER = process.env.DB_USER || 'postgres';
const PASSWORD = process.env.DB_PASSWORD || '11786822';
const BASE = arg('db', process.env.DB_NAME || 'db_gestionhoras_sigesp');

const MODULOS = {
  auth:         ['Autenticación', 'alta'],
  usuarios:     ['Usuarios', 'alta'],
  grupos:       ['Grupos', 'media'],
  permisos:     ['Permisos', 'alta'],
  auditoria:    ['Auditoría', 'media'],
  sistemas:     ['Sistemas', 'media'],
  sgh:          ['Gestión de Horas', 'alta'],
  cotizaciones: ['Cotizaciones', 'alta'],
  agente:       ['Agente IA', 'media'],
  ayuda:        ['Ayuda en línea', 'baja'],
  mantis:       ['Mantis', 'media'],
  soporte:      ['Soporte', 'alta'],
  gpi:          ['Proyectos Internos', 'alta'],
  gcd:          ['Gestión de Cambios', 'alta'],
  gii:          ['Gestión de Impacto', 'alta'],
  core:         ['Núcleo del portal', 'alta'],
  modulos:      ['Portal de módulos', 'media'],
  sec:          ['Seguridad', 'alta'],
};

const EXCLUIR_BACKEND = new Set([
  'common', 'config', 'migrations', 'seed', 'main.ts', 'app.module.ts',
]);

/* --------------------------------------------------------------------------
 * Utilidades de archivos
 * -------------------------------------------------------------------------- */

function archivos(dir, filtro) {
  const salida = [];
  if (!fs.existsSync(dir)) return salida;
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entrada.name);
    if (entrada.isDirectory()) {
      if (['node_modules', '.angular', 'dist'].includes(entrada.name)) continue;
      salida.push(...archivos(p, filtro));
    } else if (filtro(entrada.name)) {
      salida.push(p);
    }
  }
  return salida;
}

function cuerpoDesde(texto, indiceLlave) {
  let nivel = 0;
  for (let i = indiceLlave; i < texto.length; i++) {
    if (texto[i] === '{') nivel++;
    else if (texto[i] === '}') {
      nivel--;
      if (nivel === 0) return texto.slice(indiceLlave + 1, i);
    }
  }
  return '';
}

const esc = (v) => (v === null || v === undefined ? 'NULL' : `'${limpiarTexto(String(v)).replace(/'/g, "''")}'`);
const arr = (a) => `ARRAY[${(a || []).map((x) => esc(x)).join(', ')}]::text[]`;

/* --------------------------------------------------------------------------
 * Extraccion de SQL
 * -------------------------------------------------------------------------- */

const PALABRAS = new Set([
  'select', 'set', 'where', 'from', 'join', 'into', 'values', 'table', 'on',
  'conflict', 'do', 'nothing', 'returning', 'as', 'and', 'or', 'not', 'null',
]);

/** Catalogo real de tablas; evita confundir CTE/alias con tablas. */
let TABLAS_REALES = null;

function normalizarTabla(t) {
  const limpio = String(t)
    .replace(/["'`;(),]/g, '')
    .replace(/\.$/, '')
    .trim()
    .toLowerCase();
  if (!limpio || PALABRAS.has(limpio)) return null;
  if (!/^[a-z_][a-z0-9_$]*(\.[a-z_][a-z0-9_$]*)?$/.test(limpio)) return null;
  const completo = limpio.includes('.') ? limpio : `public.${limpio}`;
  if (TABLAS_REALES) {
    if (!TABLAS_REALES.has(completo) && !TABLAS_REALES.has(limpio)) return null;
  }
  return completo;
}

function tablas(body) {
  const escribe = new Set();
  const lee = new Set();
  const capturar = (re, destino) => {
    let m;
    while ((m = re.exec(body)) !== null) {
      const t = normalizarTabla(m[1]);
      if (t) destino.add(t);
    }
  };

  capturar(/\binsert\s+into\s+([A-Za-z_][\w$.]*)/gi, escribe);
  capturar(/\bupdate\s+(?!set\b)([A-Za-z_][\w$.]*)/gi, escribe);
  capturar(/\bdelete\s+from\s+([A-Za-z_][\w$.]*)/gi, escribe);
  capturar(/\btruncate\s+(?:table\s+)?([A-Za-z_][\w$.]*)/gi, escribe);
  capturar(/\bfrom\s+([A-Za-z_][\w$.]*)/gi, lee);
  capturar(/\bjoin\s+([A-Za-z_][\w$.]*)/gi, lee);

  return { escribe: [...escribe], lee: [...lee] };
}

/* --------------------------------------------------------------------------
 * Extraccion de clases NestJS
 * -------------------------------------------------------------------------- */

const CLASES = new Map(); // nombre -> { codigo, modulo, tipo, archivo }
const ENTIDADES = new Map(); // clase entidad -> schema.tabla
const EVENTOS = [];
const ARTEFACTOS = new Map();
const RELACIONES = new Set();
const PROCESOS = [];

function moduloDeRuta(archivo, base) {
  const rel = path.relative(base, archivo).replace(/\\/g, '/');
  const seg = rel.split('/')[0];
  if (!seg) return 'core';
  if (seg.endsWith('.ts')) return 'core';
  return MODULOS[seg] ? seg : 'core';
}

function tipoClase(nombre, esAngular) {
  if (/Controller$/.test(nombre)) return 'controlador';
  if (/Service$/.test(nombre)) return 'servicio';
  if (/Repository$/.test(nombre)) return 'dao';
  if (/Entity$/.test(nombre)) return 'dao';
  if (/Guard$|Strategy$|Interceptor$|Filter$|Middleware$/.test(nombre)) return 'utilidad';
  if (/Component$/.test(nombre)) return 'controlador';
  if (/Module$|Dto$|Interface$/.test(nombre)) return null;
  return esAngular ? 'utilidad' : 'servicio';
}

function decorador(node, nombre) {
  const lista = ts.canHaveDecorators(node) ? ts.getDecorators(node) || [] : [];
  for (const d of lista) {
    const e = d.expression;
    if (ts.isCallExpression(e) && e.expression.getText() === nombre) return e.arguments;
    if (!ts.isCallExpression(e) && e.getText() === nombre) return [];
  }
  return null;
}

function textoArg(arg) {
  if (!arg) return null;
  if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) return arg.text;
  return null;
}

function propsConstructor(node) {
  const props = new Map();
  const ctor = node.members.find(ts.isConstructorDeclaration);
  if (!ctor) return props;
  for (const p of ctor.parameters) {
    const nombre = p.name.getText();
    const tipoTexto = p.type ? p.type.getText() : '';
    if (!nombre || !tipoTexto) continue;
    const base = tipoTexto.replace(/<[\s\S]*$/, '').trim();
    const generico = tipoTexto.match(/Repository<\s*(\w+)\s*>/);
    props.set(nombre, { base, entidad: generico ? generico[1] : null });
  }
  return props;
}

function tablasRepositorio(body, props) {
  const escribe = new Set();
  const lee = new Set();
  const escrituras = ['save', 'insert', 'update', 'delete', 'softDelete', 'remove', 'upsert', 'increment', 'decrement'];
  const lecturas = ['find', 'findOne', 'findBy', 'findOneBy', 'count', 'findAndCount', 'createQueryBuilder', 'exist'];

  const visitar = (n) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const expr = n.expression;
      const obj = expr.expression;
      if (
        ts.isPropertyAccessExpression(obj) &&
        obj.expression.kind === ts.SyntaxKind.ThisKeyword
      ) {
        const prop = props.get(obj.name.getText());
        const tabla = prop?.entidad ? ENTIDADES.get(prop.entidad) : null;
        if (tabla) {
          const metodo = expr.name.getText();
          if (escrituras.includes(metodo)) escribe.add(tabla);
          if (lecturas.includes(metodo)) lee.add(tabla);
        }
      } else if (
        ts.isIdentifier(obj) &&
        ['manager', 'entityManager'].includes(obj.text)
      ) {
        const arg = n.arguments[0];
        const tabla = arg && ts.isIdentifier(arg) ? ENTIDADES.get(arg.text) : null;
        if (tabla) {
          const metodo = expr.name.getText();
          if (escrituras.includes(metodo)) escribe.add(tabla);
          if (lecturas.includes(metodo)) lee.add(tabla);
        }
      }
    }
    ts.forEachChild(n, visitar);
  };

  visitar(body);
  return { escribe: [...escribe], lee: [...lee] };
}

function llamadasDelCuerpo(body, props) {
  const llamadas = new Set();
  const visitar = (n) => {
    if (ts.isCallExpression(n)) {
      const expr = n.expression;
      if (ts.isPropertyAccessExpression(expr)) {
        const obj = expr.expression;
        if (ts.isPropertyAccessExpression(obj) && obj.expression.kind === ts.SyntaxKind.ThisKeyword) {
          const prop = props.get(obj.name.getText());
          if (prop?.base && CLASES.has(prop.base)) {
            llamadas.add(`${prop.base}::${expr.name.getText()}`);
          }
        } else if (ts.isIdentifier(obj) && CLASES.has(obj.text)) {
          llamadas.add(`${obj.text}::${expr.name.getText()}`);
        }
      }
    }
    ts.forEachChild(n, visitar);
  };
  if (body) visitar(body);
  return llamadas;
}

function registrarClase(nombre, modulo, tipo, archivo) {
  if (!tipo) return null;
  const codigo = `GS-CLA-${modulo.toUpperCase()}-${nombre}`.toUpperCase();
  if (CLASES.has(nombre)) return CLASES.get(nombre);
  const info = {
    codigo, modulo, nombre, tipo,
    archivo: path.relative(RAIZ, archivo).replace(/\\/g, '/'),
  };
  CLASES.set(nombre, info);
  return info;
}

function registrarBackend(fuente) {
  const modulo = moduloDeRuta(fuente.archivo, BACKEND);
  const visitar = (n) => {
    if (ts.isClassDeclaration(n) && n.name) {
      registrarClase(n.name.text, modulo, tipoClase(n.name.text, false), fuente.archivo);

      const argsEntity = decorador(n, 'Entity');
      if (argsEntity && argsEntity[0]) {
        let tabla = null;
        let esquema = 'public';
        if (ts.isObjectLiteralExpression(argsEntity[0])) {
          for (const p of argsEntity[0].properties) {
            if (!ts.isPropertyAssignment(p)) continue;
            const clave = p.name.getText();
            const valor = textoArg(p.initializer);
            if (clave === 'name') tabla = valor;
            if (clave === 'schema' && valor) esquema = valor;
          }
        } else {
          tabla = textoArg(argsEntity[0]);
        }
        if (tabla) ENTIDADES.set(n.name.text, `${esquema}.${tabla.toLowerCase()}`);
      }
    }
    ts.forEachChild(n, visitar);
  };
  visitar(fuente.sf);
}

function procesarBackend(fuente) {
  const modulo = moduloDeRuta(fuente.archivo, BACKEND);
  const archivoRel = path.relative(RAIZ, fuente.archivo).replace(/\\/g, '/');

  const visitar = (n) => {
    if (ts.isClassDeclaration(n) && n.name) {
      const info = CLASES.get(n.name.text);
      if (!info) {
        ts.forEachChild(n, visitar);
        return;
      }

      const props = propsConstructor(n);
      const argsController = decorador(n, 'Controller');
      const base = argsController ? textoArg(argsController[0]) || '' : '';

      for (const m of n.members) {
        if (!ts.isMethodDeclaration(m) || !m.body) continue;
        const metodo = m.name.getText();
        if (metodo === 'constructor') continue;

        const body = m.body.getText();
        const { escribe, lee } = tablas(body);
        const repo = tablasRepositorio(m.body, props);
        for (const t of repo.escribe) if (!escribe.includes(t)) escribe.push(t);
        for (const t of repo.lee) if (!lee.includes(t)) lee.push(t);
        const llamadas = llamadasDelCuerpo(m.body, props);

        for (const verbo of ['Get', 'Post', 'Put', 'Patch', 'Delete']) {
          const args = decorador(m, verbo);
          if (!args) continue;
          const sub = textoArg(args[0]) || '';
          const ruta = [base, sub].filter(Boolean).join('/');
          const art = `GS-ART-EP-${verbo.toUpperCase()}-${ruta.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()}`;
          ARTEFACTOS.set(art, {
            codigo: art, modulo, clase: info.codigo, tipo: 'endpoint',
            referencia: `${verbo.toUpperCase()} /api/v1/${ruta}`,
            descripcion: `Endpoint ${info.nombre}.${metodo}`,
          });
          RELACIONES.add(`${info.codigo}|${art}|usa`);
        }

        if (!escribe.length && !lee.length && !llamadas.size) continue;

        const codigoEvento = `GS-EVT-${modulo.toUpperCase()}-${info.nombre}-${metodo}`.toUpperCase();
        EVENTOS.push({
          codigo: codigoEvento,
          modulo,
          clase: info.nombre,
          claseCodigo: info.codigo,
          metodo,
          archivo: archivoRel,
          escribe,
          lee,
          llamadas: [...llamadas],
        });

        for (const t of escribe) {
          const art = `GS-ART-TAB-${t.replace(/\./g, '_').toUpperCase()}`;
          ARTEFACTOS.set(art, {
            codigo: art, modulo, clase: info.codigo, tipo: 'tabla_bd',
            referencia: t, descripcion: 'Tabla accedida por gestionsigesp',
          });
          RELACIONES.add(`${info.codigo}|${art}|escribe`);
          RELACIONES.add(`GS-${modulo.toUpperCase()}|${art}|escribe`);
        }
        for (const t of lee) {
          const art = `GS-ART-TAB-${t.replace(/\./g, '_').toUpperCase()}`;
          if (!ARTEFACTOS.has(art)) {
            ARTEFACTOS.set(art, {
              codigo: art, modulo, clase: info.codigo, tipo: 'tabla_bd',
              referencia: t, descripcion: 'Tabla accedida por gestionsigesp',
            });
          }
          RELACIONES.add(`${info.codigo}|${art}|lee`);
          RELACIONES.add(`GS-${modulo.toUpperCase()}|${art}|lee`);
        }
      }
    }
    ts.forEachChild(n, visitar);
  };

  visitar(fuente.sf);
}

function registrarAngular(fuente, soloRegistrar = false) {
  const rel = path.relative(FRONTEND, fuente.archivo).replace(/\\/g, '/');
  const seg = rel.split('/')[0];
  const modulo = MODULOS[seg] ? seg : 'core';

  const visitar = (n) => {
    if (ts.isClassDeclaration(n) && n.name) {
      const nombre = n.name.text;
      if (/Module$/.test(nombre)) {
        ts.forEachChild(n, visitar);
        return;
      }
      const esComponente = !!decorador(n, 'Component');
      const esServicio = !!decorador(n, 'Injectable');
      if (!esComponente && !esServicio) {
        ts.forEachChild(n, visitar);
        return;
      }

      const info = registrarClase(
        nombre,
        modulo,
        esComponente ? 'controlador' : 'servicio',
        fuente.archivo,
      );
      if (!info || soloRegistrar) {
        ts.forEachChild(n, visitar);
        return;
      }

      if (esComponente) {
        const ruta = `/${modulo}/${rel.split('/').slice(1).join('/').replace(/\.component\.ts$/, '')}`;
        const art = `GS-ART-PAN-${ruta.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()}`;
        ARTEFACTOS.set(art, {
          codigo: art, modulo, clase: info.codigo, tipo: 'pantalla',
          referencia: ruta, descripcion: `Pantalla ${nombre}`,
        });
        RELACIONES.add(`${info.codigo}|${art}|usa`);
      }

      const props = propsConstructor(n);
      for (const m of n.members) {
        if (!ts.isMethodDeclaration(m) || !m.body) continue;
        for (const llamada of llamadasDelCuerpo(m.body, props)) {
          const [clase] = llamada.split('::');
          const destino = CLASES.get(clase);
          if (destino) RELACIONES.add(`${info.codigo}|${destino.codigo}|invoca`);
        }
      }
    }
    ts.forEachChild(n, visitar);
  };

  visitar(fuente.sf);
}

/* --------------------------------------------------------------------------
 * Construccion del grafo
 * -------------------------------------------------------------------------- */

function construir() {
  const leer = (archivo) => {
    const texto = fs.readFileSync(archivo, 'utf8');
    return {
      archivo,
      texto,
      sf: ts.createSourceFile(archivo, texto, ts.ScriptTarget.Latest, true),
    };
  };

  const backendFuentes = archivos(BACKEND, (n) => n.endsWith('.ts') && !n.endsWith('.d.ts'))
    .filter((archivo) => {
      const rel = path.relative(BACKEND, archivo).replace(/\\/g, '/');
      return !EXCLUIR_BACKEND.has(rel.split('/')[0]);
    })
    .map(leer);

  const angularFuentes = archivos(
    FRONTEND,
    (n) => n.endsWith('.component.ts') || n.endsWith('.service.ts'),
  ).map(leer);

  // 1. Registrar todas las clases para resolver llamadas entre archivos.
  for (const fuente of backendFuentes) registrarBackend(fuente);
  for (const fuente of angularFuentes) registrarAngular(fuente, true);

  // 2. Eventos, artefactos y relaciones.
  for (const fuente of backendFuentes) procesarBackend(fuente);
  for (const fuente of angularFuentes) registrarAngular(fuente, false);

  // Modulos efectivamente usados
  const usados = new Set([...CLASES.values()].map((c) => c.modulo));
  const modulos = [...usados].map((clave) => ({
    codigo: `GS-${clave.toUpperCase()}`,
    clave,
    nombre: (MODULOS[clave] || [clave, 'media'])[0],
    criticidad: (MODULOS[clave] || [clave, 'media'])[1],
  }));

  // Procesos: uno por modulo
  for (const m of modulos) {
    const clases = [...CLASES.values()].filter((c) => c.modulo === m.clave);
    if (!clases.length) continue;
    const controlador = clases.find((c) => c.tipo === 'controlador');
    const servicio = clases.find((c) => c.tipo === 'servicio');
    const codigo = `GS-PROC-${m.clave.toUpperCase()}-001`;
    PROCESOS.push({
      codigo,
      modulo: m.codigo,
      nombre: `${m.nombre} (gestionsigesp)`,
      descripcion: 'Proceso derivado de los controladores y servicios del modulo',
      controller: controlador?.nombre || null,
      modelo: servicio?.nombre || null,
      clases: clases.map((c) => ({ codigo: c.codigo, rol: c.tipo })),
    });
  }

  // Resolver llamadas entre eventos
  const porClaseMetodo = new Map();
  for (const e of EVENTOS) porClaseMetodo.set(`${e.clase}::${e.metodo}`, e);

  const llamadasResueltas = new Set();
  for (const e of EVENTOS) {
    for (const llamada of e.llamadas) {
      const [clase, metodo] = llamada.split('::');
      const destino = porClaseMetodo.get(`${clase}::${metodo}`);
      if (!destino) continue;
      llamadasResueltas.add(`${e.codigo}|${destino.codigo}`);
      const origenClase = CLASES.get(e.clase);
      const destinoClase = CLASES.get(clase);
      if (origenClase && destinoClase) {
        RELACIONES.add(`${origenClase.codigo}|${destinoClase.codigo}|invoca`);
        if (origenClase.modulo !== destinoClase.modulo) {
          RELACIONES.add(`GS-${origenClase.modulo.toUpperCase()}|GS-${destinoClase.modulo.toUpperCase()}|depende_de`);
        }
      }
    }
  }

  return { modulos, llamadasResueltas };
}

/* --------------------------------------------------------------------------
 * SQL del paquete
 * -------------------------------------------------------------------------- */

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

function generarSQL(grafo) {
  const { modulos, llamadasResueltas } = grafo;
  const s = [];

  s.push(`-- GII - grafo de gestionsigesp (objetivo ${OBJETIVO})`);
  s.push(`-- Generado: ${new Date().toISOString()}`);
  s.push(`-- Backend: ${BACKEND}`);
  s.push(`-- Frontend: ${FRONTEND}`);
  s.push('');
  s.push("SET client_encoding = 'UTF8';");
  s.push('BEGIN;');
  s.push('');
  s.push('-- 1. Limpieza del objetivo');
  s.push(`DELETE FROM gii.relacion WHERE objetivo_codigo = '${OBJETIVO}';`);
  s.push(`DELETE FROM gii.evento WHERE objetivo_codigo = '${OBJETIVO}';`);
  s.push(`DELETE FROM gii.proceso_clase WHERE proceso_codigo IN (SELECT codigo FROM gii.proceso WHERE objetivo_codigo = '${OBJETIVO}');`);
  s.push(`DELETE FROM gii.proceso WHERE objetivo_codigo = '${OBJETIVO}';`);
  s.push(`DELETE FROM gii.artefacto WHERE codigo LIKE 'GS-ART-%';`);
  s.push(`DELETE FROM gii.clase WHERE codigo LIKE 'GS-CLA-%';`);
  s.push(`DELETE FROM gii.modulo WHERE objetivo_codigo = '${OBJETIVO}';`);
  s.push('');

  s.push(insertar('modulo',
    ['codigo', 'nombre', 'descripcion', 'stack', 'criticidad', 'activo', 'objetivo_codigo'],
    modulos.map((m) => [
      esc(m.codigo), esc(m.nombre), esc('Modulo de gestionsigesp'),
      esc('nuevo'), esc(m.criticidad), 'true', esc(OBJETIVO),
    ]),
  ));

  s.push(insertar('clase',
    ['codigo', 'modulo_codigo', 'nombre', 'tipo', 'archivo_doc', 'confianza'],
    [...CLASES.values()].map((c) => [
      esc(c.codigo), esc(`GS-${c.modulo.toUpperCase()}`), esc(c.nombre),
      esc(c.tipo), esc(c.archivo), esc('alta'),
    ]),
  ));

  s.push(insertar('artefacto',
    ['codigo', 'modulo_codigo', 'clase_codigo', 'tipo', 'referencia', 'descripcion'],
    [...ARTEFACTOS.values()].map((a) => [
      esc(a.codigo), esc(`GS-${a.modulo.toUpperCase()}`), esc(a.clase),
      esc(a.tipo), esc(a.referencia), esc(a.descripcion),
    ]),
  ));

  s.push(insertar('proceso',
    ['codigo', 'modulo_codigo', 'nombre', 'descripcion', 'controller', 'modelo', 'objetivo_codigo'],
    PROCESOS.map((p) => [
      esc(p.codigo), esc(p.modulo), esc(p.nombre), esc(p.descripcion),
      esc(p.controller), esc(p.modelo), esc(OBJETIVO),
    ]),
  ));

  s.push(insertar('proceso_clase',
    ['proceso_codigo', 'clase_codigo', 'rol'],
    PROCESOS.flatMap((p) => p.clases.map((c) => [esc(p.codigo), esc(c.codigo), esc(c.rol)])),
  ));

  s.push(insertar('evento',
    ['codigo', 'modulo_codigo', 'clase_codigo', 'clase', 'metodo', 'archivo',
      'tablas_escritas', 'tablas_leidas', 'llamadas', 'total_tablas', 'objetivo_codigo'],
    EVENTOS.map((e) => [
      esc(e.codigo), esc(`GS-${e.modulo.toUpperCase()}`), esc(e.claseCodigo),
      esc(e.clase), esc(e.metodo), esc(e.archivo),
      arr(e.escribe), arr(e.lee), arr(e.llamadas),
      String(e.escribe.length + e.lee.length), esc(OBJETIVO),
    ]),
  ));

  const eventoArtefacto = EVENTOS.flatMap((e) => [
    ...e.escribe.map((t) => [
      esc(e.codigo), esc(`GS-ART-TAB-${t.replace(/\./g, '_').toUpperCase()}`), esc('escribe'),
    ]),
    ...e.lee.map((t) => [
      esc(e.codigo), esc(`GS-ART-TAB-${t.replace(/\./g, '_').toUpperCase()}`), esc('lee'),
    ]),
  ]);
  s.push(insertar('evento_artefacto', ['evento_codigo', 'artefacto_codigo', 'tipo'], eventoArtefacto));

  const llamadas = [...llamadasResueltas].map((x) => {
    const [origen, destino] = x.split('|');
    const ev = EVENTOS.find((e) => e.codigo === destino);
    return [esc(origen), esc(destino), esc(ev.clase), esc(ev.metodo)];
  });
  s.push(insertar('evento_llamada',
    ['evento_codigo', 'destino_codigo', 'clase_destino', 'metodo_destino'], llamadas));

  const rel = [...RELACIONES].map((x) => {
    const [origen, destino, tipo] = x.split('|');
    const tipoNodo = (c) =>
      c.startsWith('GS-ART-') ? 'artefacto' : c.startsWith('GS-CLA-') ? 'clase' : 'modulo';
    return [
      esc(tipoNodo(origen)), esc(origen), esc(tipoNodo(destino)), esc(destino), esc(tipo),
      esc('Generado por analisis estatico de gestionsigesp'), esc('codigo'), esc('alta'),
      'true', esc(OBJETIVO),
    ];
  });
  s.push(insertar('relacion',
    ['origen_tipo', 'origen_codigo', 'destino_tipo', 'destino_codigo',
      'tipo_relacion', 'justificacion', 'fuente', 'confianza', 'activo', 'objetivo_codigo'],
    rel));

  s.push('COMMIT;');
  s.push('');
  return s.join('\n');
}

/* --------------------------------------------------------------------------
 * Principal
 * -------------------------------------------------------------------------- */

async function cargarCatalogo(cliente) {
  const { rows } = await cliente.query(
    `SELECT table_schema, table_name
       FROM information_schema.tables
      WHERE table_type = 'BASE TABLE'
        AND table_schema NOT IN ('pg_catalog', 'information_schema')`,
  );
  TABLAS_REALES = new Set();
  for (const r of rows) {
    TABLAS_REALES.add(`${r.table_schema}.${r.table_name}`);
    TABLAS_REALES.add(r.table_name);
  }
  console.log(`Catalogo : ${rows.length} tablas`);
}

async function main() {
  console.log(`Backend : ${BACKEND}`);
  console.log(`Frontend: ${FRONTEND}`);

  const conectar = () =>
    new Client({
      host: HOST, port: PORT, user: USER, password: PASSWORD, database: BASE,
    });

  let cliente = null;
  try {
    cliente = conectar();
    await cliente.connect();
    await cargarCatalogo(cliente);
  } catch (e) {
    console.warn(`Sin catalogo de tablas: ${e.message}`);
    if (cliente) {
      await cliente.end().catch(() => {});
      cliente = null;
    }
  }

  const grafo = construir();
  console.log('');
  console.log(`Modulos  : ${grafo.modulos.length}`);
  console.log(`Clases   : ${CLASES.size}`);
  console.log(`Eventos  : ${EVENTOS.length}`);
  console.log(`Artefactos: ${ARTEFACTOS.size}`);
  console.log(`Procesos : ${PROCESOS.length}`);
  console.log(`Relaciones: ${RELACIONES.size}`);
  console.log(`Llamadas : ${grafo.llamadasResueltas.size}`);

  if (!EVENTOS.length) throw new Error('No se generaron eventos: revise las rutas');

  const sql = generarSQL(grafo);
  fs.mkdirSync(SALIDA, { recursive: true });
  const archivo = path.join(SALIDA, '20_grafo.sql');
  fs.writeFileSync(archivo, sql, 'utf8');

  const manifest = {
    formato: 'gii-grafo-gestionsigesp/1',
    generado_en: new Date().toISOString(),
    objetivo: OBJETIVO,
    backend: BACKEND,
    frontend: FRONTEND,
    conteos: {
      modulos: grafo.modulos.length,
      clases: CLASES.size,
      eventos: EVENTOS.length,
      artefactos: ARTEFACTOS.size,
      procesos: PROCESOS.length,
      relaciones: RELACIONES.size,
      llamadas: grafo.llamadasResueltas.size,
    },
    archivo: {
      nombre: '20_grafo.sql',
      bytes: fs.statSync(archivo).size,
      sha256: crypto.createHash('sha256').update(fs.readFileSync(archivo)).digest('hex'),
    },
  };
  fs.writeFileSync(path.join(SALIDA, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

  console.log('');
  console.log(`Paquete: ${SALIDA}`);
  console.log(`20_grafo.sql: ${(fs.statSync(archivo).size / 1024).toFixed(1)} KB`);

  if (!CARGAR) {
    if (cliente) await cliente.end();
    console.log('Carga omitida (--sin-cargar).');
    return;
  }

  if (!cliente) {
    cliente = conectar();
    await cliente.connect();
  }
  try {
    await cliente.query(sql);
    const { rows } = await cliente.query(
      `SELECT
         (SELECT count(*) FROM gii.modulo WHERE objetivo_codigo = $1)::int AS modulos,
         (SELECT count(*) FROM gii.evento WHERE objetivo_codigo = $1)::int AS eventos,
         (SELECT count(*) FROM gii.relacion WHERE objetivo_codigo = $1)::int AS relaciones`,
      [OBJETIVO],
    );
    console.log('');
    console.log(`Cargado en ${BASE}:`, rows[0]);
  } finally {
    await cliente.end();
  }
}

main().catch((e) => {
  console.error('Error en la extraccion:', e.message);
  process.exit(1);
});
