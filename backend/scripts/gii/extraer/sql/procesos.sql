-- ============================================================
-- GII · Procesos documentados (desde documentos/*.md)
-- ============================================================

CREATE TABLE IF NOT EXISTS gii.stg_proceso (
  codigo        text, modulo_codigo text, nombre text, descripcion text,
  controller    text, modelo text, doc_origen text, seccion text
);

CREATE TABLE IF NOT EXISTS gii.stg_proceso_clase (
  proceso_codigo text, clase text, rol text, modulo_codigo text
);

CREATE TABLE IF NOT EXISTS gii.proceso (
  codigo        text PRIMARY KEY,
  modulo_codigo text NOT NULL REFERENCES gii.modulo(codigo),
  nombre        text NOT NULL,
  descripcion   text,
  controller    text,
  modelo        text,
  doc_origen    text,
  seccion       text
);

CREATE TABLE IF NOT EXISTS gii.proceso_clase (
  proceso_codigo text NOT NULL REFERENCES gii.proceso(codigo) ON DELETE CASCADE,
  clase_codigo   text NOT NULL,
  rol            text NOT NULL DEFAULT 'modelo',
  PRIMARY KEY (proceso_codigo, clase_codigo, rol)
);

CREATE INDEX IF NOT EXISTS ix_proceso_modulo ON gii.proceso (modulo_codigo);
CREATE INDEX IF NOT EXISTS ix_proceso_clase  ON gii.proceso_clase (clase_codigo);

-- ------------------------------------------------------------
-- Carga
-- ------------------------------------------------------------
INSERT INTO gii.proceso (codigo, modulo_codigo, nombre, descripcion, controller, modelo, doc_origen, seccion)
SELECT s.codigo, s.modulo_codigo, s.nombre, s.descripcion, s.controller, s.modelo, s.doc_origen, s.seccion
FROM gii.stg_proceso s
WHERE s.modulo_codigo IN (SELECT codigo FROM gii.modulo)
ON CONFLICT (codigo) DO NOTHING;

-- Mapeo exacto (quitando .php)
INSERT INTO gii.proceso_clase (proceso_codigo, clase_codigo, rol)
SELECT DISTINCT s.proceso_codigo, c.codigo, s.rol
FROM gii.stg_proceso_clase s
JOIN gii.clase c
  ON c.modulo_codigo = s.modulo_codigo
 AND lower(c.nombre) = lower(regexp_replace(s.clase, '\.php$', '', 'i'))
ON CONFLICT DO NOTHING;

-- Mapeo por prefijo (versiones fechadas, sufijos 1..5, Detail, etc.)
INSERT INTO gii.proceso_clase (proceso_codigo, clase_codigo, rol)
SELECT DISTINCT s.proceso_codigo, c.codigo, s.rol
FROM gii.stg_proceso_clase s
JOIN gii.clase c
  ON c.modulo_codigo = s.modulo_codigo
 AND lower(c.nombre) LIKE lower(regexp_replace(s.clase, '\.php$', '', 'i')) || '%'
WHERE NOT EXISTS (
  SELECT 1 FROM gii.proceso_clase pc
  WHERE pc.proceso_codigo = s.proceso_codigo
    AND pc.clase_codigo = c.codigo
    AND pc.rol = s.rol
)
ON CONFLICT DO NOTHING;

-- Mapeo Controller -> Model por convención de nombre
INSERT INTO gii.proceso_clase (proceso_codigo, clase_codigo, rol)
SELECT DISTINCT pc.proceso_codigo, m.codigo, 'modelo'
FROM gii.proceso_clase pc
JOIN gii.clase c ON c.codigo = pc.clase_codigo
JOIN gii.clase m
  ON m.modulo_codigo = c.modulo_codigo
 AND lower(regexp_replace(m.nombre, '[0-9]+$', '')) =
     lower(regexp_replace(regexp_replace(c.nombre, '(Controller|Controlador)', 'Model', 'i'), '[0-9]+$', ''))
WHERE pc.rol = 'controller'
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------
-- Vista con conteo de eventos
-- ------------------------------------------------------------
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
