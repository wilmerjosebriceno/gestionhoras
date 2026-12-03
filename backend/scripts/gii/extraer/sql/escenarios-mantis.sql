-- ============================================================
-- GII · Escenarios de regresión desde Mantis + checklist operativo
-- ============================================================

-- ------------------------------------------------------------
-- 1. Funcionalidad "general" por módulo (agrupador)
-- ------------------------------------------------------------
INSERT INTO gii.funcionalidad (codigo, modulo_codigo, nombre, descripcion, criticidad, activo)
SELECT 'FUN-' || replace(m.codigo, 'MOD-', ''),
       m.codigo,
       m.nombre || ' — funcionalidad general',
       'Agrupador para escenarios derivados de incidencias Mantis',
       m.criticidad,
       true
FROM gii.modulo m
WHERE NOT EXISTS (
  SELECT 1 FROM gii.funcionalidad f
  WHERE f.codigo = 'FUN-' || replace(m.codigo, 'MOD-', '')
);

-- ------------------------------------------------------------
-- 2. Un escenario de regresión por incidencia con evidencia
-- ------------------------------------------------------------
INSERT INTO gii.escenario
  (codigo, funcionalidad_codigo, titulo, tipo, prioridad, precondiciones, pasos,
   resultado_esperado, automatizable, origen, activo)
WITH ev AS (
  SELECT i.id,
         i.mantis_id,
         i.modulo_codigo,
         i.resumen,
         i.severidad,
         string_agg(DISTINCT 'MOD-' || upper(a.modulo), ', '
                    ORDER BY 'MOD-' || upper(a.modulo)) AS modulos,
         string_agg(DISTINCT a.archivo, ', '
                    ORDER BY a.archivo) AS archivos
  FROM gii.incidente i
  JOIN gii.mantis_archivo a ON a.mantis_id = i.mantis_id
  WHERE i.modulo_codigo IS NOT NULL
  GROUP BY i.id, i.mantis_id, i.modulo_codigo, i.resumen, i.severidad
)
SELECT 'ESC-M' || e.mantis_id,
       'FUN-' || replace(e.modulo_codigo, 'MOD-', ''),
       left(regexp_replace(e.resumen, '^\[[^\]]+\]\s*', ''), 180),
       'regresion',
       CASE WHEN e.severidad = 'alta' THEN 1 ELSE 2 END,
       'Entorno con datos del cliente y permisos en: ' || e.modulos,
       '1. Reproducir el caso del ticket Mantis ' || e.mantis_id || '.'
         || ' 2. Aplicar los pasos descritos en las notas de cierre.'
         || ' 3. Verificar los módulos: ' || e.modulos || '.'
         || ' 4. Confirmar que no se alteró: ' || e.archivos || '.',
       'El síntoma no se reproduce y los módulos ' || e.modulos || ' conservan su operación.',
       false,
       'mantis',
       true
FROM ev e
WHERE NOT EXISTS (SELECT 1 FROM gii.escenario x WHERE x.codigo = 'ESC-M' || e.mantis_id);

-- ------------------------------------------------------------
-- 3. Cobertura del escenario: módulos y clases afectadas
-- ------------------------------------------------------------
INSERT INTO gii.escenario_cobertura (escenario_codigo, nodo_tipo, nodo_codigo)
SELECT DISTINCT 'ESC-M' || a.mantis_id, 'modulo', 'MOD-' || upper(a.modulo)
FROM gii.mantis_archivo a
JOIN gii.escenario e ON e.codigo = 'ESC-M' || a.mantis_id
JOIN gii.modulo m ON m.codigo = 'MOD-' || upper(a.modulo)
ON CONFLICT DO NOTHING;

INSERT INTO gii.escenario_cobertura (escenario_codigo, nodo_tipo, nodo_codigo)
SELECT DISTINCT 'ESC-M' || a.mantis_id, 'clase', a.clase_codigo
FROM gii.mantis_archivo a
JOIN gii.escenario e ON e.codigo = 'ESC-M' || a.mantis_id
WHERE a.clase_codigo IS NOT NULL
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------
-- 4. Función: generar checklist de un ticket
--    p_tipo: 'clase' | 'artefacto' | 'modulo'
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION gii.fn_generar_checklist(
  p_mantis_id   text,
  p_tipo        text,
  p_codigo      text,
  p_profundidad int DEFAULT 2
)
RETURNS int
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

-- ------------------------------------------------------------
-- 5. Vista operativa del checklist
-- ------------------------------------------------------------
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
       (SELECT count(*)
        FROM gii.escenario_cobertura ec
        WHERE ec.nodo_tipo = imp.nodo_tipo
          AND ec.nodo_codigo = imp.nodo_codigo) AS escenarios,
       (SELECT count(*)
        FROM gii.ejecucion e
        JOIN gii.escenario_cobertura ec
          ON ec.escenario_codigo = e.escenario_codigo
        WHERE e.incidente_id = i.id
          AND ec.nodo_tipo = imp.nodo_tipo
          AND ec.nodo_codigo = imp.nodo_codigo
          AND e.resultado = 'pass') AS escenarios_ok
FROM gii.impacto imp
JOIN gii.incidente i ON i.id = imp.incidente_id
LEFT JOIN gii.modulo m      ON imp.nodo_tipo = 'modulo'    AND m.codigo  = imp.nodo_codigo
LEFT JOIN gii.artefacto ar  ON imp.nodo_tipo = 'artefacto' AND ar.codigo = imp.nodo_codigo
LEFT JOIN gii.clase c       ON imp.nodo_tipo = 'clase'     AND c.codigo  = imp.nodo_codigo;

-- Checklist pendiente por ticket
CREATE OR REPLACE VIEW gii.v_checklist_pendiente AS
SELECT mantis_id, resumen, nodo, nodo_codigo, regla_codigo, escenarios
FROM gii.v_checklist_operativo
WHERE obligatorio AND estado = 'pendiente'
ORDER BY profundidad, nodo;
