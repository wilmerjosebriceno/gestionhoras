-- ============================================================================
-- GII - Verificacion posterior a la carga
-- Falla (exit 1) si el grafo no quedo consistente.
-- ============================================================================

DO $$
DECLARE
  v_obj text := '__OBJETIVO__';
  n     int;
  enc   text;
BEGIN
  SELECT pg_encoding_to_char(encoding) INTO enc
    FROM pg_database WHERE datname = current_database();
  IF enc NOT IN ('UTF8', 'LATIN9', 'WIN1252') THEN
    RAISE EXCEPTION 'Codificacion % no soportada por el paquete GII', enc;
  END IF;
  RAISE NOTICE 'Base: %, codificacion: %', current_database(), enc;

  IF NOT EXISTS (SELECT 1 FROM gii.objetivo WHERE codigo = v_obj) THEN
    RAISE EXCEPTION 'No existe el objetivo % en gii.objetivo', v_obj;
  END IF;

  SELECT count(*) INTO n FROM gii.modulo WHERE objetivo_codigo = v_obj;
  IF n = 0 THEN
    RAISE EXCEPTION 'Sin modulos para el objetivo %', v_obj;
  END IF;

  SELECT count(*) INTO n FROM gii.evento WHERE objetivo_codigo = v_obj;
  IF n = 0 THEN
    RAISE EXCEPTION 'Sin eventos para el objetivo %', v_obj;
  END IF;

  SELECT count(*) INTO n FROM gii.relacion WHERE objetivo_codigo = v_obj;
  IF n = 0 THEN
    RAISE EXCEPTION 'Sin relaciones para el objetivo %', v_obj;
  END IF;

  IF to_regprocedure('gii.fn_checklist_evento(text,integer)') IS NULL THEN
    RAISE EXCEPTION 'Falta la funcion gii.fn_checklist_evento';
  END IF;
  IF to_regprocedure('gii.fn_checklist_clase(text,integer)') IS NULL THEN
    RAISE EXCEPTION 'Falta la funcion gii.fn_checklist_clase';
  END IF;
  IF to_regclass('gii.v_checklist_operativo') IS NULL THEN
    RAISE EXCEPTION 'Falta la vista gii.v_checklist_operativo';
  END IF;

  -- Avisos: no bloquean la carga, pero indican calidad del grafo.
  SELECT count(*) INTO n
    FROM gii.evento e
    LEFT JOIN gii.clase c ON c.codigo = e.clase_codigo
   WHERE e.objetivo_codigo = v_obj AND c.codigo IS NULL;
  IF n > 0 THEN
    RAISE WARNING '% eventos sin clase registrada', n;
  END IF;

  SELECT count(*) INTO n
    FROM gii.proceso_clase pc
    LEFT JOIN gii.clase c ON c.codigo = pc.clase_codigo
   WHERE c.codigo IS NULL;
  IF n > 0 THEN
    RAISE WARNING '% mapeos proceso-clase sin clase registrada', n;
  END IF;
END $$;

SELECT 'modulos'       AS tabla, count(*)::text AS filas FROM gii.modulo       WHERE objetivo_codigo = '__OBJETIVO__'
UNION ALL SELECT 'procesos',   count(*)::text FROM gii.proceso      WHERE objetivo_codigo = '__OBJETIVO__'
UNION ALL SELECT 'clases',     count(*)::text FROM gii.clase
UNION ALL SELECT 'eventos',    count(*)::text FROM gii.evento       WHERE objetivo_codigo = '__OBJETIVO__'
UNION ALL SELECT 'escrituras', count(*)::text FROM gii.evento       WHERE objetivo_codigo = '__OBJETIVO__' AND cardinality(tablas_escritas) > 0
UNION ALL SELECT 'llamadas',   count(*)::text FROM gii.evento_llamada
UNION ALL SELECT 'relaciones', count(*)::text FROM gii.relacion     WHERE objetivo_codigo = '__OBJETIVO__'
UNION ALL SELECT 'escenarios', count(*)::text FROM gii.escenario
ORDER BY 1;

-- Prueba funcional: el checklist debe responder para un evento conocido.
SELECT count(*)::text AS modulos_en_checklist
  FROM gii.fn_checklist_evento(
    (SELECT codigo FROM gii.evento
      WHERE objetivo_codigo = '__OBJETIVO__'
        AND cardinality(tablas_escritas) > 0
      ORDER BY codigo LIMIT 1),
    2
  );
