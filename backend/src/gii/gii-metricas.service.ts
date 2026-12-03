import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

const filtro = (v?: string): string | null => {
  const t = (v ?? '').trim();
  return t === '' ? null : t;
};

@Injectable()
export class GiiMetricasService {
  constructor(private readonly dataSource: DataSource) {}

  /** Indicadores globales de operacion y cobertura. */
  async resumen(objetivo?: string): Promise<any> {
    const obj = filtro(objetivo);
    const filas = await this.dataSource.query(
      `SELECT
         (SELECT count(*) FROM gii.modulo  m WHERE ($1::text IS NULL OR m.objetivo_codigo = $1))::int AS modulos,
         (SELECT count(*) FROM gii.evento  e WHERE ($1::text IS NULL OR e.objetivo_codigo = $1))::int AS eventos,
         (SELECT count(*) FROM gii.evento  e
           WHERE ($1::text IS NULL OR e.objetivo_codigo = $1)
             AND cardinality(e.tablas_escritas) > 0)::int AS escrituras,
         (SELECT count(*) FROM gii.escenario e
           WHERE $1::text IS NULL OR EXISTS (
             SELECT 1 FROM gii.escenario_cobertura ec
             JOIN gii.modulo m ON m.codigo = ec.nodo_codigo
             WHERE ec.escenario_codigo = e.codigo
               AND ec.nodo_tipo = 'modulo'
               AND m.objetivo_codigo = $1))::int AS escenarios,
         (SELECT count(*) FROM gii.incidente i
           LEFT JOIN gii.modulo m ON m.codigo = i.modulo_codigo
           WHERE $1::text IS NULL OR m.objetivo_codigo = $1)::int AS incidentes,
         (SELECT count(*) FROM gii.impacto imp
           JOIN gii.incidente i ON i.id = imp.incidente_id
           LEFT JOIN gii.modulo m ON m.codigo = i.modulo_codigo
           WHERE $1::text IS NULL OR m.objetivo_codigo = $1)::int AS impactos,
         (SELECT count(*) FROM gii.impacto WHERE estado = 'pendiente')::int AS pendientes,
         (SELECT count(*) FROM gii.impacto WHERE estado = 'probado')::int   AS probados,
         (SELECT count(*) FROM gii.impacto WHERE estado = 'descartado')::int AS descartados,
         (SELECT count(*) FROM gii.v_impacto_omitido)::int AS omisiones,
         (SELECT count(*) FROM gii.v_reincidencia)::int    AS reincidentes,
         (SELECT count(DISTINCT i.ticket_id)
            FROM gii.impacto imp
            JOIN gii.incidente i ON i.id = imp.incidente_id
            LEFT JOIN gii.modulo m ON m.codigo = i.modulo_codigo
           WHERE i.ticket_id IS NOT NULL
             AND ($1::text IS NULL OR m.objetivo_codigo = $1))::int AS tickets_con_checklist,
         (SELECT count(*) FROM sigespweb.tickets)::int AS tickets`,
      [obj],
    );
    return filas[0];
  }

  /** Cobertura de escenarios por modulo. */
  async cobertura(objetivo?: string): Promise<any[]> {
    return this.dataSource.query(
      `WITH base AS (
         SELECT m.codigo,
                m.nombre,
                m.criticidad,
                (SELECT count(*) FROM gii.evento e
                  WHERE e.modulo_codigo = m.codigo)::int AS eventos,
                (SELECT count(*) FROM gii.evento e
                  WHERE e.modulo_codigo = m.codigo
                    AND cardinality(e.tablas_escritas) > 0)::int AS escrituras,
                (SELECT count(*) FROM gii.escenario_cobertura ec
                  WHERE ec.nodo_tipo = 'modulo'
                    AND ec.nodo_codigo = m.codigo)::int AS escenarios,
                (SELECT count(*) FROM gii.incidente i
                  WHERE i.modulo_codigo = m.codigo)::int AS incidentes
           FROM gii.modulo m
          WHERE ($1::text IS NULL OR m.objetivo_codigo = $1)
       )
       SELECT *,
              CASE WHEN escenarios = 0 THEN 'sin_cobertura'
                   WHEN escenarios < 3 THEN 'baja'
                   ELSE 'cubierta' END AS estado
         FROM base
        ORDER BY escenarios, eventos DESC`,
      [filtro(objetivo)],
    );
  }

  /** Descartes obligatorios sin justificacion suficiente. */
  async omision(): Promise<any[]> {
    return this.dataSource.query(
      `SELECT mantis_id, resumen, nodo_tipo, nodo_codigo, regla_codigo, justificacion
         FROM gii.v_impacto_omitido
        LIMIT 100`,
    );
  }

  /** Artefactos con mas de una incidencia (reincidencia). */
  async reincidencia(): Promise<any[]> {
    return this.dataSource.query(
      `SELECT artefacto_raiz_tipo, artefacto_raiz_codigo,
              incidentes, cerrados, primero, ultimo
         FROM gii.v_reincidencia
        LIMIT 100`,
    );
  }

  /** Incidencias por modulo reportado (evidencia Mantis). */
  async incidenciasModulo(): Promise<any[]> {
    return this.dataSource.query(
      `SELECT v.modulo_reportado,
              m.nombre AS modulo,
              v.incidencias,
              v.promedio_modulos_tocados,
              v.con_multiples_modulos
         FROM gii.v_mantis_por_modulo v
         LEFT JOIN gii.modulo m ON m.codigo = v.modulo_reportado
        ORDER BY v.incidencias DESC
        LIMIT 100`,
    );
  }

  /** Impactos registrados por modulo y su avance. */
  async impactosModulo(): Promise<any[]> {
    return this.dataSource.query(
      `SELECT imp.nodo_codigo AS modulo_codigo,
              m.nombre AS modulo,
              count(*)::int AS total,
              count(*) FILTER (WHERE imp.estado = 'pendiente')::int AS pendientes,
              count(*) FILTER (WHERE imp.estado = 'probado')::int   AS probados,
              count(*) FILTER (WHERE imp.estado = 'descartado')::int AS descartados
         FROM gii.impacto imp
         JOIN gii.modulo m ON m.codigo = imp.nodo_codigo
        WHERE imp.nodo_tipo = 'modulo'
        GROUP BY imp.nodo_codigo, m.nombre
        ORDER BY total DESC
        LIMIT 100`,
    );
  }
}
