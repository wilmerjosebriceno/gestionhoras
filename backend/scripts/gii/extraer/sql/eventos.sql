-- ============================================================
-- GII · Eventos (método -> tablas -> llamadas) y checklist
-- ============================================================

CREATE TABLE IF NOT EXISTS gii.stg_evento (
  codigo          text,
  modulo_codigo   text,
  clase_codigo    text,
  clase           text,
  metodo          text,
  archivo         text,
  tablas_escritas text,
  tablas_leidas   text,
  total_tablas    text
);
ALTER TABLE gii.stg_evento ADD COLUMN IF NOT EXISTS llamadas text;

CREATE TABLE IF NOT EXISTS gii.evento (
  codigo          text PRIMARY KEY,
  modulo_codigo   text NOT NULL REFERENCES gii.modulo(codigo),
  clase_codigo    text NOT NULL,
  clase           text NOT NULL,
  metodo          text NOT NULL,
  archivo         text,
  tablas_escritas text[] NOT NULL DEFAULT '{}',
  tablas_leidas   text[] NOT NULL DEFAULT '{}',
  total_tablas    int NOT NULL DEFAULT 0
);
ALTER TABLE gii.evento ADD COLUMN IF NOT EXISTS llamadas text[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS ix_evento_clase  ON gii.evento (clase_codigo);
CREATE INDEX IF NOT EXISTS ix_evento_modulo ON gii.evento (modulo_codigo);
CREATE INDEX IF NOT EXISTS ix_evento_metodo ON gii.evento (lower(clase), metodo);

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

-- ------------------------------------------------------------
-- Carga (ejecutar \copy sobre stg_evento antes)
-- ------------------------------------------------------------
TRUNCATE gii.evento CASCADE;

INSERT INTO gii.evento
  (codigo, modulo_codigo, clase_codigo, clase, metodo, archivo,
   tablas_escritas, tablas_leidas, llamadas, total_tablas)
SELECT s.codigo,
       s.modulo_codigo,
       s.clase_codigo,
       s.clase,
       s.metodo,
       s.archivo,
       COALESCE(string_to_array(NULLIF(s.tablas_escritas, ''), '|'), '{}'),
       COALESCE(string_to_array(NULLIF(s.tablas_leidas, ''), '|'), '{}'),
       COALESCE(string_to_array(NULLIF(s.llamadas, ''), '|'), '{}'),
       COALESCE(NULLIF(s.total_tablas, '')::int, 0)
FROM gii.stg_evento s
WHERE s.modulo_codigo IN (SELECT codigo FROM gii.modulo)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO gii.evento_artefacto (evento_codigo, artefacto_codigo, tipo)
SELECT e.codigo, 'ART-TAB-' || upper(t), 'escribe'
FROM gii.evento e
CROSS JOIN LATERAL unnest(e.tablas_escritas) t
WHERE EXISTS (SELECT 1 FROM gii.artefacto a WHERE a.codigo = 'ART-TAB-' || upper(t))
ON CONFLICT DO NOTHING;

INSERT INTO gii.evento_artefacto (evento_codigo, artefacto_codigo, tipo)
SELECT e.codigo, 'ART-TAB-' || upper(t), 'lee'
FROM gii.evento e
CROSS JOIN LATERAL unnest(e.tablas_leidas) t
WHERE EXISTS (SELECT 1 FROM gii.artefacto a WHERE a.codigo = 'ART-TAB-' || upper(t))
ON CONFLICT DO NOTHING;

-- Resolver llamadas Clase::metodo -> evento destino (prefiere la clase del mismo módulo)
INSERT INTO gii.evento_llamada (evento_codigo, destino_codigo, clase_destino, metodo_destino)
SELECT DISTINCT ON (e.codigo, split_part(l, '::', 1), split_part(l, '::', 2))
       e.codigo,
       t.codigo,
       split_part(l, '::', 1),
       split_part(l, '::', 2)
FROM gii.evento e
CROSS JOIN LATERAL unnest(e.llamadas) l
JOIN gii.evento t
  ON lower(t.clase) = lower(split_part(l, '::', 1))
 AND t.metodo = split_part(l, '::', 2)
WHERE t.codigo <> e.codigo
ORDER BY e.codigo, split_part(l, '::', 1), split_part(l, '::', 2),
         (t.modulo_codigo = e.modulo_codigo) DESC, t.codigo
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------
-- Checklist por evento (incluye llamadas hasta 2 niveles)
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- Checklist por clase (incluye tablas de eventos delegados)
-- ------------------------------------------------------------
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
