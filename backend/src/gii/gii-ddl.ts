/**
 * DDL del esquema GII.
 *
 * GENERADO desde src/migrations/1970000000000-gii-schema.sql.
 * No editar a mano: cambiar el .sql y regenerar con scripts/gii/generar-ddl.js.
 *
 * Es idempotente y se ejecuta en cada arranque desde GiiSchemaService,
 * igual que los esquemas gpi y gcd.
 */
export const GII_DDL = `
-- ============================================================================
-- GII - Gestion de Impacto Integrado
-- Esquema nativo de gestionsigesp sobre la base del proyecto.
--
--   db_gestionhoras_sigesp  ->  schema gii
--
-- Idempotente: se puede ejecutar en cada arranque (lo hace GiiSchemaService).
-- Multi-objetivo: cada grafo pertenece a un sistema analizado (gii.objetivo).
--
-- Nota de codificacion: la base del proyecto usa LATIN9. Este archivo y los
-- datos importados deben evitar caracteres no representables (guion largo,
-- comillas tipograficas, flechas). El importador los normaliza.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS gii;

-- ----------------------------------------------------------------------------
-- 0. Objetivos analizados
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS gii.objetivo (
  codigo        text PRIMARY KEY,
  nombre        text NOT NULL,
  cliente       text,
  version       text,
  ruta_codigo   text,
  descripcion   text,
  activo        boolean NOT NULL DEFAULT true,
  creado_en     timestamptz NOT NULL DEFAULT now()
);

INSERT INTO gii.objetivo (codigo, nombre, cliente, version, ruta_codigo, descripcion)
VALUES
  ('SIGESP-ERP-V3', 'SIGESP ERP v3', 'INTT', '2026',
   'C:/xampp/htdocs/SigespERPv3/php',
   'ERP SIGESP v3 (PHP 8.2). Grafo extraido por analisis estatico.'),
  ('GESTIONSIGESP', 'gestionsigesp', 'SIGESP', '1.0',
   'C:/mynestapis/gestionsigesp/backend/src',
   'Portal gestionsigesp (NestJS + Angular). Segundo objetivo, pendiente de extraccion.')
ON CONFLICT (codigo) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 1. Capa de conocimiento
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS gii.modulo (
  codigo          text PRIMARY KEY,
  nombre          text NOT NULL,
  descripcion     text,
  stack           text NOT NULL DEFAULT 'legacy'
                  CHECK (stack IN ('legacy','nuevo','mixto')),
  criticidad      text NOT NULL DEFAULT 'media'
                  CHECK (criticidad IN ('alta','media','baja')),
  dueno           text,
  activo          boolean NOT NULL DEFAULT true,
  objetivo_codigo text NOT NULL DEFAULT 'SIGESP-ERP-V3'
                  REFERENCES gii.objetivo(codigo),
  creado_en       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE gii.modulo
  ADD COLUMN IF NOT EXISTS objetivo_codigo text NOT NULL DEFAULT 'SIGESP-ERP-V3'
  REFERENCES gii.objetivo(codigo);

CREATE INDEX IF NOT EXISTS ix_modulo_objetivo ON gii.modulo (objetivo_codigo);

CREATE TABLE IF NOT EXISTS gii.clase (
  codigo         text PRIMARY KEY,
  modulo_codigo  text NOT NULL REFERENCES gii.modulo(codigo),
  nombre         text NOT NULL,
  tipo           text NOT NULL DEFAULT 'servicio'
                 CHECK (tipo IN ('dao','servicio','controlador','utilidad','proceso','reporte')),
  archivo_doc    text,
  descripcion    text,
  confianza      text NOT NULL DEFAULT 'media'
                 CHECK (confianza IN ('alta','media','baja'))
);

CREATE TABLE IF NOT EXISTS gii.funcionalidad (
  codigo         text PRIMARY KEY,
  modulo_codigo  text NOT NULL REFERENCES gii.modulo(codigo),
  nombre         text NOT NULL,
  descripcion    text,
  pantalla       text,
  permiso        text,
  criticidad     text NOT NULL DEFAULT 'media'
                 CHECK (criticidad IN ('alta','media','baja')),
  ayuda_url      text,
  activo         boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS gii.artefacto (
  codigo         text PRIMARY KEY,
  modulo_codigo  text NOT NULL REFERENCES gii.modulo(codigo),
  clase_codigo   text REFERENCES gii.clase(codigo),
  tipo           text NOT NULL
                 CHECK (tipo IN ('tabla_bd','endpoint','archivo','reporte_pdf','permiso','pantalla')),
  referencia     text NOT NULL,
  descripcion    text
);

CREATE TABLE IF NOT EXISTS gii.relacion (
  id              bigserial PRIMARY KEY,
  origen_tipo     text NOT NULL CHECK (origen_tipo IN ('modulo','clase','funcionalidad','artefacto','escenario')),
  origen_codigo   text NOT NULL,
  destino_tipo    text NOT NULL CHECK (destino_tipo IN ('modulo','clase','funcionalidad','artefacto','escenario')),
  destino_codigo  text NOT NULL,
  tipo_relacion   text NOT NULL
                  CHECK (tipo_relacion IN ('invoca','depende_de','comparte_tabla','usa',
                                           'escribe','lee','recalcula','publica_evento','extiende','requiere_permiso')),
  justificacion   text,
  fuente          text NOT NULL DEFAULT 'doc'
                  CHECK (fuente IN ('doc','experto','mantis','codigo')),
  confianza       text NOT NULL DEFAULT 'media'
                  CHECK (confianza IN ('alta','media','baja')),
  activo          boolean NOT NULL DEFAULT true,
  objetivo_codigo text NOT NULL DEFAULT 'SIGESP-ERP-V3'
                  REFERENCES gii.objetivo(codigo),
  creado_en       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (origen_tipo, origen_codigo, destino_tipo, destino_codigo, tipo_relacion)
);

ALTER TABLE gii.relacion
  ADD COLUMN IF NOT EXISTS objetivo_codigo text NOT NULL DEFAULT 'SIGESP-ERP-V3'
  REFERENCES gii.objetivo(codigo);

CREATE INDEX IF NOT EXISTS ix_rel_origen   ON gii.relacion (origen_tipo, origen_codigo)   WHERE activo;
CREATE INDEX IF NOT EXISTS ix_rel_destino  ON gii.relacion (destino_tipo, destino_codigo) WHERE activo;
CREATE INDEX IF NOT EXISTS ix_rel_objetivo ON gii.relacion (objetivo_codigo);

CREATE TABLE IF NOT EXISTS gii.regla (
  codigo        text PRIMARY KEY,
  nombre        text NOT NULL,
  descripcion   text NOT NULL,
  profundidad   int  NOT NULL DEFAULT 2,
  obligatorio   boolean NOT NULL DEFAULT true
);

INSERT INTO gii.regla (codigo, nombre, descripcion, profundidad, obligatorio) VALUES
('R1','Tabla compartida','La tabla es usada por mas de un modulo; todos sus consumidores deben revisarse.',1,true),
('R2','Catalogo maestro','Cambia un catalogo (cliente, proceso, tipo, usuario); revisar consumidores y reportes.',2,true),
('R3','Seguridad y permisos','Cambia acceso, grupo o sistema; revisar login, guards, menu y modulos del sistema.',2,true),
('R4','Reportes y PDF','Cambia un dato de origen; revisar reportes que agregan ese dato (totales y subtotales).',2,true),
('R5','Numeracion y documento','Cambia correlativo o estructura de documento; revisar emision, anulacion, duplicados y migracion.',1,true),
('R6','Integracion entre modulos','Cambio en un modulo funcional que otro consume; revisar modulos integrados.',2,true),
('R7','Datos derivados','Cambia el origen de un dato recalculado; revisar tablas derivadas y dashboards.',1,true),
('R8','Doble stack','Cambia logica en un stack; verificar equivalencia en el otro stack.',2,false)
ON CONFLICT (codigo) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. Procesos documentados
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS gii.proceso (
  codigo          text PRIMARY KEY,
  modulo_codigo   text NOT NULL REFERENCES gii.modulo(codigo),
  nombre          text NOT NULL,
  descripcion     text,
  controller      text,
  modelo          text,
  doc_origen      text,
  seccion         text,
  objetivo_codigo text NOT NULL DEFAULT 'SIGESP-ERP-V3'
                  REFERENCES gii.objetivo(codigo)
);

ALTER TABLE gii.proceso
  ADD COLUMN IF NOT EXISTS objetivo_codigo text NOT NULL DEFAULT 'SIGESP-ERP-V3'
  REFERENCES gii.objetivo(codigo);

CREATE INDEX IF NOT EXISTS ix_proceso_modulo   ON gii.proceso (modulo_codigo);
CREATE INDEX IF NOT EXISTS ix_proceso_objetivo ON gii.proceso (objetivo_codigo);

CREATE TABLE IF NOT EXISTS gii.proceso_clase (
  proceso_codigo text NOT NULL REFERENCES gii.proceso(codigo) ON DELETE CASCADE,
  clase_codigo   text NOT NULL,
  rol            text NOT NULL DEFAULT 'modelo',
  PRIMARY KEY (proceso_codigo, clase_codigo, rol)
);

CREATE INDEX IF NOT EXISTS ix_proceso_clase ON gii.proceso_clase (clase_codigo);

-- ----------------------------------------------------------------------------
-- 3. Eventos (metodo -> tablas -> llamadas)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS gii.evento (
  codigo          text PRIMARY KEY,
  modulo_codigo   text NOT NULL REFERENCES gii.modulo(codigo),
  clase_codigo    text NOT NULL,
  clase           text NOT NULL,
  metodo          text NOT NULL,
  archivo         text,
  tablas_escritas text[] NOT NULL DEFAULT '{}',
  tablas_leidas   text[] NOT NULL DEFAULT '{}',
  llamadas        text[] NOT NULL DEFAULT '{}',
  total_tablas    int NOT NULL DEFAULT 0,
  objetivo_codigo text NOT NULL DEFAULT 'SIGESP-ERP-V3'
                  REFERENCES gii.objetivo(codigo)
);

ALTER TABLE gii.evento ADD COLUMN IF NOT EXISTS llamadas text[] NOT NULL DEFAULT '{}';
ALTER TABLE gii.evento
  ADD COLUMN IF NOT EXISTS objetivo_codigo text NOT NULL DEFAULT 'SIGESP-ERP-V3'
  REFERENCES gii.objetivo(codigo);

CREATE INDEX IF NOT EXISTS ix_evento_clase    ON gii.evento (clase_codigo);
CREATE INDEX IF NOT EXISTS ix_evento_modulo   ON gii.evento (modulo_codigo);
CREATE INDEX IF NOT EXISTS ix_evento_metodo   ON gii.evento (lower(clase), metodo);
CREATE INDEX IF NOT EXISTS ix_evento_objetivo ON gii.evento (objetivo_codigo);

CREATE TABLE IF NOT EXISTS gii.evento_artefacto (
  evento_codigo    text NOT NULL REFERENCES gii.evento(codigo) ON DELETE CASCADE,
  artefacto_codigo text NOT NULL,
  tipo             text NOT NULL CHECK (tipo IN ('escribe','lee')),
  PRIMARY KEY (evento_codigo, artefacto_codigo, tipo)
);

CREATE TABLE IF NOT EXISTS gii.evento_llamada (
  evento_codigo  text NOT NULL REFERENCES gii.evento(codigo) ON DELETE CASCADE,
  destino_codigo text NOT NULL REFERENCES gii.evento(codigo) ON DELETE CASCADE,
  clase_destino  text NOT NULL,
  metodo_destino text NOT NULL,
  PRIMARY KEY (evento_codigo, destino_codigo)
);

CREATE INDEX IF NOT EXISTS ix_llamada_destino ON gii.evento_llamada (destino_codigo);

-- ----------------------------------------------------------------------------
-- 4. Escenarios de regresion
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS gii.escenario (
  codigo               text PRIMARY KEY,
  funcionalidad_codigo text NOT NULL REFERENCES gii.funcionalidad(codigo),
  titulo               text NOT NULL,
  tipo                 text NOT NULL DEFAULT 'regresion'
                       CHECK (tipo IN ('smoke','regresion','integracion','datos','reporte')),
  prioridad            int  NOT NULL DEFAULT 2,
  precondiciones       text,
  pasos                text,
  resultado_esperado   text,
  automatizable        boolean NOT NULL DEFAULT false,
  origen               text NOT NULL DEFAULT 'experto'
                       CHECK (origen IN ('mantis','experto','doc','soporte')),
  activo               boolean NOT NULL DEFAULT true
);

ALTER TABLE gii.escenario DROP CONSTRAINT IF EXISTS escenario_origen_check;
ALTER TABLE gii.escenario ADD CONSTRAINT escenario_origen_check
  CHECK (origen IN ('mantis','experto','doc','soporte'));

CREATE TABLE IF NOT EXISTS gii.escenario_cobertura (
  escenario_codigo text NOT NULL REFERENCES gii.escenario(codigo) ON DELETE CASCADE,
  nodo_tipo        text NOT NULL CHECK (nodo_tipo IN ('modulo','clase','funcionalidad','artefacto')),
  nodo_codigo      text NOT NULL,
  PRIMARY KEY (escenario_codigo, nodo_tipo, nodo_codigo)
);

CREATE INDEX IF NOT EXISTS ix_cobertura_nodo ON gii.escenario_cobertura (nodo_tipo, nodo_codigo);

-- ----------------------------------------------------------------------------
-- 5. Operacion: incidencias, impactos y ejecuciones
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS gii.incidente (
  id                    bigserial PRIMARY KEY,
  mantis_id             text UNIQUE,
  ticket_id             bigint,
  origen                text NOT NULL DEFAULT 'mantis',
  proyecto              text,
  resumen               text NOT NULL,
  descripcion           text,
  modulo_codigo         text REFERENCES gii.modulo(codigo),
  funcionalidad_codigo  text REFERENCES gii.funcionalidad(codigo),
  artefacto_raiz_tipo   text CHECK (artefacto_raiz_tipo IN ('modulo','clase','funcionalidad','artefacto')),
  artefacto_raiz_codigo text,
  severidad             text CHECK (severidad IN ('alta','media','baja')),
  estado                text,
  fecha_reporte         date,
  fecha_cierre          date,
  version               text,
  causa_raiz            text,
  resolucion            text,
  creado_en             timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE gii.incidente ADD COLUMN IF NOT EXISTS ticket_id bigint;
ALTER TABLE gii.incidente ADD COLUMN IF NOT EXISTS origen text NOT NULL DEFAULT 'mantis';

DO $$
BEGIN
  ALTER TABLE gii.incidente
    ADD CONSTRAINT ck_incidente_origen CHECK (origen IN ('mantis','soporte'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS ix_inc_modulo  ON gii.incidente (modulo_codigo);
CREATE INDEX IF NOT EXISTS ix_inc_raiz    ON gii.incidente (artefacto_raiz_tipo, artefacto_raiz_codigo);
CREATE INDEX IF NOT EXISTS ix_inc_ticket  ON gii.incidente (ticket_id);

CREATE TABLE IF NOT EXISTS gii.impacto (
  id             bigserial PRIMARY KEY,
  incidente_id   bigint NOT NULL REFERENCES gii.incidente(id) ON DELETE CASCADE,
  nodo_tipo      text NOT NULL CHECK (nodo_tipo IN ('modulo','clase','funcionalidad','artefacto','escenario')),
  nodo_codigo    text NOT NULL,
  regla_codigo   text REFERENCES gii.regla(codigo),
  profundidad    int  NOT NULL DEFAULT 1,
  obligatorio    boolean NOT NULL DEFAULT true,
  estado         text NOT NULL DEFAULT 'pendiente'
                 CHECK (estado IN ('pendiente','confirmado','descartado','probado','no_aplica')),
  justificacion  text,
  confirmado_por text,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (incidente_id, nodo_tipo, nodo_codigo)
);

CREATE TABLE IF NOT EXISTS gii.ejecucion (
  id               bigserial PRIMARY KEY,
  incidente_id     bigint REFERENCES gii.incidente(id) ON DELETE CASCADE,
  escenario_codigo text NOT NULL REFERENCES gii.escenario(codigo),
  ejecutor         text,
  fecha            timestamptz NOT NULL DEFAULT now(),
  resultado        text NOT NULL CHECK (resultado IN ('pass','fail','bloqueado')),
  evidencia_url    text,
  observacion      text
);

-- ----------------------------------------------------------------------------
-- 6. Mantis (origen de las incidencias)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS gii.mantis_nota (
  mantis_id text NOT NULL,
  nota_id   bigint NOT NULL,
  fecha     date,
  tipo      text,
  texto     text,
  PRIMARY KEY (mantis_id, nota_id)
);

CREATE TABLE IF NOT EXISTS gii.mantis_archivo (
  id           bigserial PRIMARY KEY,
  mantis_id    text NOT NULL,
  modulo       text NOT NULL,
  clase        text NOT NULL,
  archivo      text NOT NULL,
  clase_codigo text,
  UNIQUE (mantis_id, archivo)
);

-- ----------------------------------------------------------------------------
-- 7. Tablas de carga (staging)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS gii.stg_evento (
  codigo          text,
  modulo_codigo   text,
  clase_codigo    text,
  clase           text,
  metodo          text,
  archivo         text,
  tablas_escritas text,
  tablas_leidas   text,
  llamadas        text,
  total_tablas    text
);

CREATE TABLE IF NOT EXISTS gii.stg_proceso (
  codigo        text, modulo_codigo text, nombre text, descripcion text,
  controller    text, modelo text, doc_origen text, seccion text
);

CREATE TABLE IF NOT EXISTS gii.stg_proceso_clase (
  proceso_codigo text, clase text, rol text, modulo_codigo text
);

CREATE TABLE IF NOT EXISTS gii.stg_mantis (
  mantis_id        text,
  proyecto         text,
  resumen          text,
  descripcion      text,
  modulo_codigo    text,
  modulo_detectado text,
  severidad        text,
  severidad_mantis text,
  estado           text,
  resolucion       text,
  fecha_reporte    text,
  fecha_cierre     text,
  reporter         text,
  handler          text,
  notas_count      text,
  archivos_count   text
);

-- ----------------------------------------------------------------------------
-- 8. Funciones del grafo
-- ----------------------------------------------------------------------------

-- Recorre el grafo en sentido inverso: "quien depende de mi".
-- Semantica de arista: origen depende de destino.
CREATE OR REPLACE FUNCTION gii.fn_impacto(
  p_tipo        text,
  p_codigo      text,
  p_profundidad int DEFAULT 2
)
RETURNS TABLE (
  nivel      int,
  tipo_nodo  text,
  codigo     text,
  etiqueta   text,
  via        text,
  confianza  text,
  ruta       text
)
LANGUAGE sql STABLE AS $$
WITH RECURSIVE arbol AS (
  SELECT 0 AS nivel,
         p_tipo::text   AS tipo_nodo,
         p_codigo::text AS codigo,
         NULL::text     AS via,
         'alta'::text   AS confianza,
         ARRAY[p_tipo || ':' || p_codigo] AS ruta
  UNION ALL
  SELECT a.nivel + 1,
         r.origen_tipo,
         r.origen_codigo,
         r.tipo_relacion,
         CASE
           WHEN a.confianza = 'baja'  OR r.confianza = 'baja'  THEN 'baja'
           WHEN a.confianza = 'media' OR r.confianza = 'media' THEN 'media'
           ELSE 'alta'
         END,
         a.ruta || (r.origen_tipo || ':' || r.origen_codigo)
  FROM arbol a
  JOIN gii.relacion r
    ON r.destino_tipo = a.tipo_nodo
   AND r.destino_codigo = a.codigo
   AND r.activo
  WHERE a.nivel < p_profundidad
    AND NOT ((r.origen_tipo || ':' || r.origen_codigo) = ANY (a.ruta))
)
SELECT a.nivel,
       a.tipo_nodo,
       a.codigo,
       COALESCE(m.nombre, c.nombre, f.nombre, ar.referencia, e.titulo, a.codigo) AS etiqueta,
       a.via,
       a.confianza,
       array_to_string(a.ruta, ' -> ') AS ruta
FROM arbol a
LEFT JOIN gii.modulo        m  ON a.tipo_nodo = 'modulo'        AND m.codigo  = a.codigo
LEFT JOIN gii.clase         c  ON a.tipo_nodo = 'clase'         AND c.codigo  = a.codigo
LEFT JOIN gii.funcionalidad f  ON a.tipo_nodo = 'funcionalidad' AND f.codigo  = a.codigo
LEFT JOIN gii.artefacto     ar ON a.tipo_nodo = 'artefacto'     AND ar.codigo = a.codigo
LEFT JOIN gii.escenario     e  ON a.tipo_nodo = 'escenario'     AND e.codigo  = a.codigo
WHERE a.nivel > 0
ORDER BY a.nivel, a.tipo_nodo, a.codigo;
$$;

-- Solo escrituras: lo que obliga a probar.
CREATE OR REPLACE FUNCTION gii.fn_impacto_escritura(
  p_tipo        text,
  p_codigo      text,
  p_profundidad int DEFAULT 2
)
RETURNS TABLE (
  nivel      int,
  tipo_nodo  text,
  codigo     text,
  etiqueta   text,
  via        text,
  confianza  text,
  ruta       text
)
LANGUAGE sql STABLE AS $$
WITH RECURSIVE arbol AS (
  SELECT 0 AS nivel,
         p_tipo::text   AS tipo_nodo,
         p_codigo::text AS codigo,
         NULL::text     AS via,
         'alta'::text   AS confianza,
         ARRAY[p_tipo || ':' || p_codigo] AS ruta
  UNION ALL
  SELECT a.nivel + 1,
         r.origen_tipo,
         r.origen_codigo,
         r.tipo_relacion,
         CASE
           WHEN a.confianza = 'baja'  OR r.confianza = 'baja'  THEN 'baja'
           WHEN a.confianza = 'media' OR r.confianza = 'media' THEN 'media'
           ELSE 'alta'
         END,
         a.ruta || (r.origen_tipo || ':' || r.origen_codigo)
  FROM arbol a
  JOIN gii.relacion r
    ON r.destino_tipo = a.tipo_nodo
   AND r.destino_codigo = a.codigo
   AND r.activo
   AND r.tipo_relacion IN ('escribe','depende_de','recalcula')
  WHERE a.nivel < p_profundidad
    AND NOT ((r.origen_tipo || ':' || r.origen_codigo) = ANY (a.ruta))
)
SELECT a.nivel,
       a.tipo_nodo,
       a.codigo,
       COALESCE(m.nombre, c.nombre, f.nombre, ar.referencia, e.titulo, a.codigo) AS etiqueta,
       a.via,
       a.confianza,
       array_to_string(a.ruta, ' -> ') AS ruta
FROM arbol a
LEFT JOIN gii.modulo        m  ON a.tipo_nodo = 'modulo'        AND m.codigo  = a.codigo
LEFT JOIN gii.clase         c  ON a.tipo_nodo = 'clase'         AND c.codigo  = a.codigo
LEFT JOIN gii.funcionalidad f  ON a.tipo_nodo = 'funcionalidad' AND f.codigo  = a.codigo
LEFT JOIN gii.artefacto     ar ON a.tipo_nodo = 'artefacto'     AND ar.codigo = a.codigo
LEFT JOIN gii.escenario     e  ON a.tipo_nodo = 'escenario'     AND e.codigo  = a.codigo
WHERE a.nivel > 0
ORDER BY a.nivel, a.tipo_nodo, a.codigo;
$$;

-- Checklist por evento: incluye eventos delegados hasta 2 niveles.
CREATE OR REPLACE FUNCTION gii.fn_checklist_evento(
  p_evento      text,
  p_profundidad int DEFAULT 2
)
RETURNS TABLE (
  modulo_codigo text,
  modulo        text,
  regla         text,
  profundidad   int,
  escenarios    bigint
)
LANGUAGE sql STABLE AS $$
WITH RECURSIVE ev AS (
  SELECT p_evento::text AS codigo, 0 AS nivel
  UNION
  SELECT l.destino_codigo, e.nivel + 1
  FROM ev e
  JOIN gii.evento_llamada l ON l.evento_codigo = e.codigo
  WHERE e.nivel < 2
),
arts AS (
  SELECT DISTINCT ea.artefacto_codigo
  FROM ev
  JOIN gii.evento_artefacto ea ON ea.evento_codigo = ev.codigo
  WHERE ea.tipo = 'escribe'
),
imp AS (
  SELECT f.codigo, min(f.nivel) AS nivel
  FROM arts a
  CROSS JOIN LATERAL gii.fn_impacto_escritura('artefacto', a.artefacto_codigo, p_profundidad) f
  WHERE f.tipo_nodo = 'modulo'
  GROUP BY f.codigo
)
SELECT i.codigo,
       m.nombre,
       CASE WHEN i.nivel = 1 THEN 'R1' ELSE 'R6' END,
       i.nivel,
       (SELECT count(*) FROM gii.escenario_cobertura ec
         WHERE ec.nodo_tipo = 'modulo' AND ec.nodo_codigo = i.codigo)
FROM imp i
JOIN gii.modulo m ON m.codigo = i.codigo
ORDER BY i.nivel, m.nombre;
$$;

-- Checklist por clase: incluye tablas de eventos delegados.
CREATE OR REPLACE FUNCTION gii.fn_checklist_clase(
  p_clase       text,
  p_profundidad int DEFAULT 2
)
RETURNS TABLE (
  modulo_codigo text,
  modulo        text,
  regla         text,
  profundidad   int,
  escenarios    bigint
)
LANGUAGE sql STABLE AS $$
WITH evs AS (
  SELECT e.codigo FROM gii.evento e WHERE e.clase_codigo = p_clase
  UNION
  SELECT l.destino_codigo
  FROM gii.evento_llamada l
  JOIN gii.evento e ON e.codigo = l.evento_codigo
  WHERE e.clase_codigo = p_clase
),
arts AS (
  SELECT DISTINCT ea.artefacto_codigo
  FROM gii.evento_artefacto ea
  WHERE ea.evento_codigo IN (SELECT codigo FROM evs)
    AND ea.tipo = 'escribe'
),
imp AS (
  SELECT f.codigo, min(f.nivel) AS nivel
  FROM arts a
  CROSS JOIN LATERAL gii.fn_impacto_escritura('artefacto', a.artefacto_codigo, p_profundidad) f
  WHERE f.tipo_nodo = 'modulo'
  GROUP BY f.codigo
)
SELECT i.codigo,
       m.nombre,
       CASE WHEN i.nivel = 1 THEN 'R1' ELSE 'R6' END,
       i.nivel,
       (SELECT count(*) FROM gii.escenario_cobertura ec
         WHERE ec.nodo_tipo = 'modulo' AND ec.nodo_codigo = i.codigo)
FROM imp i
JOIN gii.modulo m ON m.codigo = i.codigo
ORDER BY i.nivel, m.nombre;
$$;

-- Genera y persiste el checklist de una incidencia (snapshot).
CREATE OR REPLACE FUNCTION gii.fn_generar_checklist(
  p_mantis_id   text,
  p_tipo        text,
  p_codigo      text,
  p_profundidad int DEFAULT 2
)
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  v_id bigint;
  v_n  int := 0;
BEGIN
  SELECT id INTO v_id FROM gii.incidente WHERE mantis_id = p_mantis_id;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'La incidencia % no existe en gii.incidente', p_mantis_id;
  END IF;

  UPDATE gii.incidente
  SET artefacto_raiz_tipo = p_tipo,
      artefacto_raiz_codigo = p_codigo
  WHERE id = v_id;

  IF p_tipo = 'clase' THEN
    INSERT INTO gii.impacto
      (incidente_id, nodo_tipo, nodo_codigo, regla_codigo, profundidad, obligatorio, estado, justificacion)
    SELECT DISTINCT v_id,
           f.tipo_nodo,
           f.codigo,
           CASE f.via WHEN 'escribe' THEN 'R1'
                      WHEN 'recalcula' THEN 'R7'
                      WHEN 'depende_de' THEN 'R6'
                      ELSE 'R6' END,
           f.nivel,
           true,
           'pendiente',
           'Sugerido por el grafo: ' || f.via || ' desde ' || p_codigo
    FROM gii.relacion r
    CROSS JOIN LATERAL gii.fn_impacto_escritura('artefacto', r.destino_codigo, p_profundidad) f
    WHERE r.origen_tipo = 'clase'
      AND r.origen_codigo = p_codigo
      AND r.destino_tipo = 'artefacto'
      AND r.tipo_relacion = 'escribe'
      AND r.activo
      AND f.tipo_nodo = 'modulo'
    ON CONFLICT (incidente_id, nodo_tipo, nodo_codigo) DO NOTHING;
  ELSE
    INSERT INTO gii.impacto
      (incidente_id, nodo_tipo, nodo_codigo, regla_codigo, profundidad, obligatorio, estado, justificacion)
    SELECT v_id,
           f.tipo_nodo,
           f.codigo,
           CASE f.via WHEN 'escribe' THEN 'R1'
                      WHEN 'recalcula' THEN 'R7'
                      WHEN 'depende_de' THEN 'R6'
                      ELSE 'R6' END,
           f.nivel,
           true,
           'pendiente',
           'Sugerido por el grafo: ' || f.via
    FROM gii.fn_impacto_escritura(p_tipo, p_codigo, p_profundidad) f
    WHERE f.tipo_nodo IN ('modulo','artefacto')
    ON CONFLICT (incidente_id, nodo_tipo, nodo_codigo) DO NOTHING;
  END IF;

  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. Vistas
-- ----------------------------------------------------------------------------

CREATE OR REPLACE VIEW gii.v_checklist AS
SELECT i.id                AS incidente_id,
       i.mantis_id,
       i.resumen,
       imp.nodo_tipo,
       imp.nodo_codigo,
       r.nombre            AS regla,
       imp.profundidad,
       imp.obligatorio,
       imp.estado,
       imp.justificacion,
       imp.confirmado_por
FROM gii.incidente i
JOIN gii.impacto imp ON imp.incidente_id = i.id
LEFT JOIN gii.regla r ON r.codigo = imp.regla_codigo
ORDER BY imp.obligatorio DESC, imp.profundidad, imp.nodo_tipo;

CREATE OR REPLACE VIEW gii.v_checklist_operativo AS
SELECT i.mantis_id,
       i.resumen,
       i.severidad,
       imp.nodo_tipo,
       imp.nodo_codigo,
       COALESCE(m.nombre, ar.referencia, c.nombre, imp.nodo_codigo) AS nodo,
       imp.regla_codigo,
       imp.profundidad,
       imp.obligatorio,
       imp.estado,
       imp.justificacion,
       (SELECT count(*) FROM gii.escenario_cobertura ec
         WHERE ec.nodo_tipo = imp.nodo_tipo AND ec.nodo_codigo = imp.nodo_codigo) AS escenarios,
       (SELECT count(*) FROM gii.ejecucion e
          JOIN gii.escenario_cobertura ec ON ec.escenario_codigo = e.escenario_codigo
         WHERE e.incidente_id = i.id
           AND ec.nodo_tipo = imp.nodo_tipo
           AND ec.nodo_codigo = imp.nodo_codigo
           AND e.resultado = 'pass') AS escenarios_ok
FROM gii.impacto imp
JOIN gii.incidente i ON i.id = imp.incidente_id
LEFT JOIN gii.modulo m    ON imp.nodo_tipo = 'modulo'    AND m.codigo = imp.nodo_codigo
LEFT JOIN gii.artefacto ar ON imp.nodo_tipo = 'artefacto' AND ar.codigo = imp.nodo_codigo
LEFT JOIN gii.clase c     ON imp.nodo_tipo = 'clase'     AND c.codigo = imp.nodo_codigo;

CREATE OR REPLACE VIEW gii.v_checklist_pendiente AS
SELECT mantis_id, resumen, nodo, nodo_codigo, regla_codigo, escenarios
FROM gii.v_checklist_operativo
WHERE obligatorio AND estado = 'pendiente'
ORDER BY profundidad, nodo;

CREATE OR REPLACE VIEW gii.v_cobertura_critica AS
SELECT f.codigo,
       f.nombre,
       f.modulo_codigo,
       COUNT(DISTINCT ec.escenario_codigo) AS escenarios,
       CASE WHEN COUNT(DISTINCT ec.escenario_codigo) = 0 THEN 'sin_cobertura'
            WHEN COUNT(DISTINCT ec.escenario_codigo) <  2 THEN 'cobertura_baja'
            ELSE 'cubierta' END AS estado
FROM gii.funcionalidad f
LEFT JOIN gii.escenario_cobertura ec
       ON ec.nodo_tipo = 'funcionalidad' AND ec.nodo_codigo = f.codigo
WHERE f.criticidad = 'alta' AND f.activo
GROUP BY f.codigo, f.nombre, f.modulo_codigo;

CREATE OR REPLACE VIEW gii.v_reincidencia AS
SELECT artefacto_raiz_tipo,
       artefacto_raiz_codigo,
       COUNT(*) AS incidentes,
       COUNT(*) FILTER (WHERE fecha_cierre IS NOT NULL) AS cerrados,
       MIN(fecha_reporte) AS primero,
       MAX(fecha_reporte) AS ultimo
FROM gii.incidente
WHERE artefacto_raiz_codigo IS NOT NULL
GROUP BY artefacto_raiz_tipo, artefacto_raiz_codigo
HAVING COUNT(*) > 1
ORDER BY incidentes DESC;

CREATE OR REPLACE VIEW gii.v_impacto_omitido AS
SELECT i.mantis_id,
       i.resumen,
       imp.nodo_tipo,
       imp.nodo_codigo,
       imp.regla_codigo,
       imp.justificacion
FROM gii.impacto imp
JOIN gii.incidente i ON i.id = imp.incidente_id
WHERE imp.obligatorio
  AND imp.estado = 'descartado'
  AND (imp.justificacion IS NULL OR length(trim(imp.justificacion)) < 15);

CREATE OR REPLACE VIEW gii.v_cumplimiento AS
SELECT i.id AS incidente_id,
       i.mantis_id,
       COUNT(*) FILTER (WHERE imp.obligatorio)                               AS impactos_obligatorios,
       COUNT(*) FILTER (WHERE imp.obligatorio AND imp.estado = 'pendiente')  AS pendientes,
       COUNT(*) FILTER (WHERE imp.obligatorio AND imp.estado = 'probado')    AS probados,
       COUNT(*) FILTER (WHERE imp.obligatorio AND imp.estado = 'descartado') AS descartados,
       ROUND(100.0 * COUNT(*) FILTER (WHERE imp.obligatorio AND imp.estado IN ('probado','descartado','no_aplica'))
             / NULLIF(COUNT(*) FILTER (WHERE imp.obligatorio), 0), 1)        AS pct_avance
FROM gii.incidente i
LEFT JOIN gii.impacto imp ON imp.incidente_id = i.id
GROUP BY i.id, i.mantis_id;

CREATE OR REPLACE VIEW gii.v_proceso_eventos AS
SELECT p.codigo,
       p.modulo_codigo,
       p.nombre,
       p.descripcion,
       p.controller,
       p.modelo,
       count(DISTINCT pc.clase_codigo) AS clases,
       count(DISTINCT e.codigo)        AS eventos,
       count(DISTINCT e.codigo) FILTER (WHERE cardinality(e.tablas_escritas) > 0) AS eventos_escritura
FROM gii.proceso p
LEFT JOIN gii.proceso_clase pc ON pc.proceso_codigo = p.codigo
LEFT JOIN gii.evento e        ON e.clase_codigo = pc.clase_codigo
GROUP BY p.codigo, p.modulo_codigo, p.nombre, p.descripcion, p.controller, p.modelo;

CREATE OR REPLACE VIEW gii.v_mantis_incidencia AS
SELECT i.id,
       i.mantis_id,
       i.proyecto,
       i.resumen,
       i.modulo_codigo AS modulo_reportado,
       i.severidad,
       i.estado,
       i.fecha_reporte,
       i.fecha_cierre,
       COUNT(a.id) FILTER (WHERE a.modulo IS NOT NULL) AS archivos_evidencia,
       COUNT(DISTINCT a.modulo)                        AS modulos_tocados
FROM gii.incidente i
LEFT JOIN gii.mantis_archivo a ON a.mantis_id = i.mantis_id
GROUP BY i.id, i.mantis_id, i.proyecto, i.resumen, i.modulo_codigo,
         i.severidad, i.estado, i.fecha_reporte, i.fecha_cierre;

CREATE OR REPLACE VIEW gii.v_mantis_multimodulo AS
SELECT i.mantis_id,
       i.resumen,
       i.modulo_codigo AS modulo_reportado,
       string_agg(DISTINCT 'MOD-' || upper(a.modulo), ', ' ORDER BY 'MOD-' || upper(a.modulo)) AS modulos_tocados,
       count(DISTINCT a.modulo) AS cantidad
FROM gii.incidente i
JOIN gii.mantis_archivo a ON a.mantis_id = i.mantis_id
GROUP BY i.mantis_id, i.resumen, i.modulo_codigo
HAVING count(DISTINCT a.modulo) > 1
ORDER BY count(DISTINCT a.modulo) DESC;

CREATE OR REPLACE VIEW gii.v_mantis_por_modulo AS
SELECT i.modulo_codigo AS modulo_reportado,
       count(*) AS incidencias,
       round(avg(COALESCE(m.modulos_tocados, 0::bigint)), 2) AS promedio_modulos_tocados,
       count(*) FILTER (WHERE m.modulos_tocados > 1) AS con_multiples_modulos
FROM gii.incidente i
LEFT JOIN gii.v_mantis_incidencia m ON m.mantis_id = i.mantis_id
WHERE i.modulo_codigo IS NOT NULL
GROUP BY i.modulo_codigo
ORDER BY count(*) DESC;

CREATE OR REPLACE VIEW gii.v_mantis_ratio AS
SELECT count(*) AS con_evidencia,
       count(*) FILTER (WHERE modulos_tocados > 1) AS multimodulo,
       count(*) FILTER (WHERE modulos_tocados = 1) AS un_solo_modulo,
       round(100.0 * count(*) FILTER (WHERE modulos_tocados > 1)::numeric
             / NULLIF(count(*), 0)::numeric, 1) AS pct_multimodulo
FROM gii.v_mantis_incidencia
WHERE modulos_tocados > 0;

-- ----------------------------------------------------------------------------
-- 10. Registro del sistema en Seguridad (si el modulo existe)
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF to_regclass('public.sec_sistema') IS NOT NULL THEN
    INSERT INTO public.sec_sistema (id_sistema, sistema, denominacion, descripcion, ruta, estatus)
    SELECT 'a1b2c3d4-0000-4000-8000-000000000010'::uuid,
           'GII',
           'Gestion de Impacto',
           'Analisis de impacto integrado: que modulos probar ante un cambio',
           '/gii',
           1
    WHERE NOT EXISTS (SELECT 1 FROM public.sec_sistema WHERE sistema = 'GII');
  END IF;
END $$;

`;
