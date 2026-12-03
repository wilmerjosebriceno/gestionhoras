-- ============================================================
-- GII · Carga de MantisBT
-- Requiere: schema.sql aplicado
-- ============================================================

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

-- ------------------------------------------------------------
-- Importar incidencias (staging -> definitivo)
-- ------------------------------------------------------------
INSERT INTO gii.incidente
  (mantis_id, proyecto, resumen, descripcion, modulo_codigo, severidad, estado,
   fecha_reporte, fecha_cierre, resolucion)
SELECT s.mantis_id,
       s.proyecto,
       s.resumen,
       left(s.descripcion, 4000),
       CASE WHEN s.modulo_codigo IN (SELECT codigo FROM gii.modulo)
            THEN s.modulo_codigo ELSE NULL END,
       CASE WHEN s.severidad IN ('alta','media','baja') THEN s.severidad ELSE 'media' END,
       s.estado,
       NULLIF(s.fecha_reporte, '')::date,
       NULLIF(s.fecha_cierre, '')::date,
       s.resolucion
FROM gii.stg_mantis s
WHERE s.mantis_id IS NOT NULL AND s.mantis_id <> ''
ON CONFLICT (mantis_id) DO UPDATE
SET proyecto      = EXCLUDED.proyecto,
    resumen       = EXCLUDED.resumen,
    descripcion   = EXCLUDED.descripcion,
    modulo_codigo = EXCLUDED.modulo_codigo,
    severidad     = EXCLUDED.severidad,
    estado        = EXCLUDED.estado,
    fecha_reporte = EXCLUDED.fecha_reporte,
    fecha_cierre  = EXCLUDED.fecha_cierre,
    resolucion    = EXCLUDED.resolucion;

-- ------------------------------------------------------------
-- Resolver clase_codigo de los archivos mencionados
-- ------------------------------------------------------------
UPDATE gii.mantis_archivo a
SET clase_codigo = c.codigo
FROM gii.clase c
WHERE c.modulo_codigo = 'MOD-' || upper(a.modulo)
  AND lower(c.nombre) = lower(a.clase)
  AND a.clase_codigo IS NULL;

-- ------------------------------------------------------------
-- Impacto real observado en las notas (evidencia)
-- ------------------------------------------------------------
INSERT INTO gii.impacto
  (incidente_id, nodo_tipo, nodo_codigo, regla_codigo, profundidad, obligatorio, estado, justificacion)
SELECT DISTINCT i.id,
       'modulo',
       'MOD-' || upper(a.modulo),
       'R6',
       1,
       true,
       'confirmado',
       'Evidencia Mantis: se modificó ' || a.archivo
FROM gii.mantis_archivo a
JOIN gii.incidente i ON i.mantis_id = a.mantis_id
JOIN gii.modulo m ON m.codigo = 'MOD-' || upper(a.modulo)
ON CONFLICT (incidente_id, nodo_tipo, nodo_codigo) DO NOTHING;

-- ------------------------------------------------------------
-- Vistas de análisis
-- ------------------------------------------------------------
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
       COUNT(DISTINCT a.modulo) AS cantidad
FROM gii.incidente i
JOIN gii.mantis_archivo a ON a.mantis_id = i.mantis_id
GROUP BY i.mantis_id, i.resumen, i.modulo_codigo
HAVING COUNT(DISTINCT a.modulo) > 1
ORDER BY COUNT(DISTINCT a.modulo) DESC;

CREATE OR REPLACE VIEW gii.v_mantis_ratio AS
SELECT COUNT(*)                                                          AS con_evidencia,
       COUNT(*) FILTER (WHERE modulos_tocados > 1)                       AS multimodulo,
       COUNT(*) FILTER (WHERE modulos_tocados = 1)                       AS un_solo_modulo,
       ROUND(100.0 * COUNT(*) FILTER (WHERE modulos_tocados > 1)
             / NULLIF(COUNT(*), 0), 1)                                   AS pct_multimodulo
FROM gii.v_mantis_incidencia
WHERE modulos_tocados > 0;

CREATE OR REPLACE VIEW gii.v_mantis_por_modulo AS
SELECT i.modulo_codigo AS modulo_reportado,
       COUNT(*) AS incidencias,
       ROUND(AVG(COALESCE(m.modulos_tocados, 0)), 2) AS promedio_modulos_tocados,
       COUNT(*) FILTER (WHERE m.modulos_tocados > 1) AS con_multiples_modulos
FROM gii.incidente i
LEFT JOIN gii.v_mantis_incidencia m ON m.mantis_id = i.mantis_id
WHERE i.modulo_codigo IS NOT NULL
GROUP BY i.modulo_codigo
ORDER BY incidencias DESC;
