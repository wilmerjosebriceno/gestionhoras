import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** Normaliza el filtro: cadena vacia o ausente -> null (sin filtro). */
const filtro = (v?: string): string | null => {
  const t = (v ?? '').trim();
  return t === '' ? null : t;
};

export interface GiiObjetivo {
  codigo: string;
  nombre: string;
  cliente: string | null;
  version: string | null;
  descripcion: string | null;
  activo: boolean;
}

export interface GiiResumen {
  modulos: number;
  procesos: number;
  clases: number;
  eventos: number;
  eventos_escritura: number;
  relaciones: number;
  escenarios: number;
  incidentes: number;
  impactos: number;
}

export interface GiiModulo {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  stack: string;
  criticidad: string;
  activo: boolean;
  procesos: number;
  eventos: number;
  eventos_escritura: number;
  escenarios: number;
}

export interface GiiProceso {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  clases: number;
  eventos: number;
  eventos_escritura: number;
  tipo: 'proceso' | 'clase';
}

export interface GiiEvento {
  codigo: string;
  clase: string;
  metodo: string;
  escrituras: number;
  lecturas: number;
  llamadas: number;
  tablas: string | null;
  origen: 'directo' | 'delegado';
}

export interface GiiChecklistItem {
  modulo_codigo: string;
  modulo: string;
  regla: string;
  profundidad: number;
  escenarios: number;
}

export interface GiiRelacion {
  modulo_codigo: string;
  modulo: string;
  relacion: string;
  detalle: string;
}

export interface GiiProcesoRelacionado {
  codigo: string;
  nombre: string;
  modulo_codigo: string;
  modulo: string;
  relaciones: string;
}

export interface GiiEscenario {
  codigo: string;
  titulo: string;
  tipo: string;
  prioridad: number;
}

export interface GiiIncidencia {
  id: number;
  number: string;
  title: string;
  estado: string;
  mantis_issue_id: number | null;
  client_name: string | null;
  created_at: string;
  incidente_id: number | null;
  modulo_codigo: string | null;
  total: number;
  pendientes: number;
  probados: number;
  descartados: number;
  pct_avance: number;
}

export interface GiiTicketFicha extends GiiIncidencia {
  descripcion: string | null;
  requester_name: string | null;
  resumen: string | null;
  artefacto_raiz_tipo: string | null;
  artefacto_raiz_codigo: string | null;
}

export interface GiiImpacto {
  id: number;
  nodo_tipo: string;
  nodo_codigo: string;
  nodo: string;
  regla_codigo: string | null;
  profundidad: number;
  obligatorio: boolean;
  estado: string;
  justificacion: string | null;
  escenarios: number;
}

@Injectable()
export class GiiService {
  constructor(private readonly dataSource: DataSource) {}

  /** Objetivos analizados registrados en el grafo. */
  async objetivos(): Promise<GiiObjetivo[]> {
    return this.dataSource.query(
      `SELECT codigo, nombre, cliente, version, descripcion, activo
         FROM gii.objetivo
        WHERE activo
        ORDER BY (codigo = 'SIGESP-ERP-V3') DESC, nombre`,
    );
  }

  /** Indicadores globales del grafo para el objetivo seleccionado. */
  async resumen(objetivo?: string): Promise<GiiResumen> {
    const obj = filtro(objetivo);
    const filas = await this.dataSource.query(
      `SELECT
         (SELECT count(*) FROM gii.modulo   m WHERE ($1::text IS NULL OR m.objetivo_codigo = $1))::int AS modulos,
         (SELECT count(*) FROM gii.proceso  p WHERE ($1::text IS NULL OR p.objetivo_codigo = $1))::int AS procesos,
         (SELECT count(*) FROM gii.clase    c
            JOIN gii.modulo m ON m.codigo = c.modulo_codigo
           WHERE ($1::text IS NULL OR m.objetivo_codigo = $1))::int AS clases,
         (SELECT count(*) FROM gii.evento   e WHERE ($1::text IS NULL OR e.objetivo_codigo = $1))::int AS eventos,
         (SELECT count(*) FROM gii.evento   e
           WHERE ($1::text IS NULL OR e.objetivo_codigo = $1)
             AND cardinality(e.tablas_escritas) > 0)::int AS eventos_escritura,
         (SELECT count(*) FROM gii.relacion r WHERE ($1::text IS NULL OR r.objetivo_codigo = $1))::int AS relaciones,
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
           WHERE $1::text IS NULL OR m.objetivo_codigo = $1)::int AS impactos`,
      [obj],
    );
    return filas[0];
  }

  /** Modulos del objetivo, con volumen de procesos, eventos y escenarios. */
  async modulos(objetivo?: string, texto?: string): Promise<GiiModulo[]> {
    const obj = filtro(objetivo);
    const q = filtro(texto);
    return this.dataSource.query(
      `SELECT m.codigo,
              m.nombre,
              m.descripcion,
              m.stack,
              m.criticidad,
              m.activo,
              (SELECT count(*) FROM gii.proceso p
                WHERE p.modulo_codigo = m.codigo)::int AS procesos,
              (SELECT count(*) FROM gii.evento e
                WHERE e.modulo_codigo = m.codigo)::int AS eventos,
              (SELECT count(*) FROM gii.evento e
                WHERE e.modulo_codigo = m.codigo
                  AND cardinality(e.tablas_escritas) > 0)::int AS eventos_escritura,
              (SELECT count(*) FROM gii.escenario_cobertura ec
                WHERE ec.nodo_tipo = 'modulo' AND ec.nodo_codigo = m.codigo)::int AS escenarios
         FROM gii.modulo m
        WHERE ($1::text IS NULL OR m.objetivo_codigo = $1)
          AND ($2::text IS NULL
               OR m.nombre ILIKE '%' || $2 || '%'
               OR m.codigo ILIKE '%' || $2 || '%')
        ORDER BY m.nombre`,
      [obj, q],
    );
  }

  /**
   * Procesos documentados del modulo con volumen de eventos.
   * Si el modulo no tiene procesos documentados, se derivan las clases
   * que escriben, para que el consultor siempre tenga una entrada.
   */
  async procesos(modulo: string): Promise<GiiProceso[]> {
    const filas = await this.dataSource.query(
      `SELECT p.codigo,
              p.nombre,
              p.descripcion,
              p.clases::int          AS clases,
              p.eventos::int         AS eventos,
              p.eventos_escritura::int AS eventos_escritura,
              'proceso'::text        AS tipo
         FROM gii.v_proceso_eventos p
        WHERE p.modulo_codigo = $1
          AND p.eventos > 0
        ORDER BY p.eventos_escritura DESC, p.nombre`,
      [modulo],
    );
    if (filas.length) return filas;

    return this.dataSource.query(
      `SELECT 'CLA:' || e.clase_codigo AS codigo,
              e.clase                   AS nombre,
              'Proceso no documentado (derivado del codigo)' AS descripcion,
              1                         AS clases,
              count(*)::int             AS eventos,
              count(*) FILTER (WHERE cardinality(e.tablas_escritas) > 0)::int AS eventos_escritura,
              'clase'::text             AS tipo
         FROM gii.evento e
        WHERE e.modulo_codigo = $1
          AND cardinality(e.tablas_escritas) > 0
        GROUP BY e.clase_codigo, e.clase
        ORDER BY eventos_escritura DESC, e.clase
        LIMIT 40`,
      [modulo],
    );
  }

  /**
   * Eventos del proceso (o de una clase), incluyendo los delegados:
   * metodos llamados por los del proceso que tambien escriben.
   */
  async eventos(proceso?: string, clase?: string): Promise<GiiEvento[]> {
    const union = `
      SELECT * FROM (
        SELECT DISTINCT ON (codigo)
               codigo, clase, metodo, escrituras, lecturas, llamadas, tablas, origen
        FROM (
          SELECT * FROM directos
          UNION ALL
          SELECT * FROM delegados
        ) u
        ORDER BY codigo, (origen = 'directo') DESC
      ) d
      ORDER BY escrituras DESC, clase, metodo`;

    const directos = (where: string) => `
      SELECT e.codigo, e.clase, e.metodo,
             cardinality(e.tablas_escritas)::int AS escrituras,
             cardinality(e.tablas_leidas)::int   AS lecturas,
             cardinality(e.llamadas)::int        AS llamadas,
             array_to_string(e.tablas_escritas, ', ') AS tablas,
             'directo'::text AS origen
      FROM gii.evento e
      ${where}`;

    const delegados = `
      SELECT DISTINCT t.codigo, t.clase, t.metodo,
             cardinality(t.tablas_escritas)::int AS escrituras,
             cardinality(t.tablas_leidas)::int   AS lecturas,
             cardinality(t.llamadas)::int        AS llamadas,
             array_to_string(t.tablas_escritas, ', ') AS tablas,
             'delegado'::text AS origen
      FROM directos d
      JOIN gii.evento_llamada l ON l.evento_codigo = d.codigo
      JOIN gii.evento t ON t.codigo = l.destino_codigo`;

    if (proceso) {
      return this.dataSource.query(
        `WITH directos AS (
           ${directos(`JOIN gii.proceso_clase pc ON pc.clase_codigo = e.clase_codigo
                       WHERE pc.proceso_codigo = $1`)}
         ),
         delegados AS (${delegados})
         ${union}`,
        [proceso],
      );
    }

    if (clase) {
      return this.dataSource.query(
        `WITH directos AS (
           ${directos('WHERE e.clase_codigo = $1')}
         ),
         delegados AS (${delegados})
         ${union}`,
        [clase],
      );
    }

    throw new BadRequestException('Indique proceso o clase');
  }

  /**
   * Checklist de impacto. Acepta evento, proceso, clase o modulo.
   * Devuelve los modulos que deben probarse, ordenados por prioridad.
   */
  async checklist(dto: {
    evento?: string;
    proceso?: string;
    clase?: string;
    modulo?: string;
    profundidad?: number;
  }): Promise<{ origen: { tipo: string; codigo: string }; checklist: GiiChecklistItem[] }> {
    const prof = Math.min(3, Math.max(1, Number(dto.profundidad ?? 2)));
    const evento = filtro(dto.evento);
    const proceso = filtro(dto.proceso);
    const clase = filtro(dto.clase);
    const modulo = filtro(dto.modulo);

    if (evento) {
      const filas = await this.dataSource.query(
        `SELECT modulo_codigo, modulo, regla, profundidad, escenarios::int AS escenarios
           FROM gii.fn_checklist_evento($1, $2)
          ORDER BY profundidad, modulo`,
        [evento, prof],
      );
      return { origen: { tipo: 'evento', codigo: evento }, checklist: filas };
    }

    if (proceso) {
      const filas = await this.dataSource.query(
        `WITH cls AS (
           SELECT DISTINCT clase_codigo
             FROM gii.proceso_clase
            WHERE proceso_codigo = $1
         )
         SELECT f.modulo_codigo,
                f.modulo,
                (array_agg(f.regla ORDER BY f.profundidad))[1] AS regla,
                min(f.profundidad)::int AS profundidad,
                max(f.escenarios)::int  AS escenarios
           FROM cls c
           CROSS JOIN LATERAL gii.fn_checklist_clase(c.clase_codigo, $2) f
          GROUP BY f.modulo_codigo, f.modulo
          ORDER BY profundidad, f.modulo`,
        [proceso, prof],
      );
      return { origen: { tipo: 'proceso', codigo: proceso }, checklist: filas };
    }

    if (clase) {
      const filas = await this.dataSource.query(
        `SELECT modulo_codigo, modulo, regla, profundidad, escenarios::int AS escenarios
           FROM gii.fn_checklist_clase($1, $2)
          ORDER BY profundidad, modulo`,
        [clase, prof],
      );
      return { origen: { tipo: 'clase', codigo: clase }, checklist: filas };
    }

    if (modulo) {
      const filas = await this.dataSource.query(
        `WITH f AS (
           SELECT * FROM gii.fn_impacto_escritura('modulo', $1, $2)
         )
         SELECT DISTINCT ON (f.codigo)
                f.codigo AS modulo_codigo,
                m.nombre AS modulo,
                CASE WHEN f.nivel = 1 THEN 'R1' ELSE 'R6' END AS regla,
                f.nivel::int AS profundidad,
                (SELECT count(*) FROM gii.escenario_cobertura ec
                  WHERE ec.nodo_tipo = 'modulo' AND ec.nodo_codigo = f.codigo)::int AS escenarios
           FROM f
           JOIN gii.modulo m ON m.codigo = f.codigo
          WHERE f.tipo_nodo = 'modulo'
          ORDER BY f.codigo, f.nivel`,
        [modulo, prof],
      );
      return { origen: { tipo: 'modulo', codigo: modulo }, checklist: filas };
    }

    throw new BadRequestException('Indique evento, proceso, clase o modulo');
  }

  /**
   * Modulos y procesos documentados relacionados con el evento, proceso o clase.
   * Es la vista de integracion: quien llama, quien es llamado, quien comparte tabla.
   */
  async relaciones(dto: {
    evento?: string;
    proceso?: string;
    clase?: string;
  }): Promise<{ relaciones: GiiRelacion[]; procesos: GiiProcesoRelacionado[] }> {
    const evento = filtro(dto.evento);
    const proceso = filtro(dto.proceso);
    const clase = filtro(dto.clase);

    let seed: string;
    let param: string;
    if (evento) {
      seed = 'SELECT $1::text AS codigo';
      param = evento;
    } else if (proceso) {
      seed = `SELECT e.codigo
                FROM gii.evento e
                JOIN gii.proceso_clase pc ON pc.clase_codigo = e.clase_codigo
               WHERE pc.proceso_codigo = $1`;
      param = proceso;
    } else if (clase) {
      seed = 'SELECT e.codigo FROM gii.evento e WHERE e.clase_codigo = $1';
      param = clase;
    } else {
      throw new BadRequestException('Indique evento, proceso o clase');
    }

    const relaciones = await this.dataSource.query(
      `WITH RECURSIVE evs AS (
          ${seed}
          UNION
          SELECT l.destino_codigo
            FROM evs e
            JOIN gii.evento_llamada l ON l.evento_codigo = e.codigo
       ),
       arts AS (
          SELECT DISTINCT ea.artefacto_codigo, ea.tipo
            FROM gii.evento_artefacto ea
           WHERE ea.evento_codigo IN (SELECT codigo FROM evs)
       ),
       rel AS (
          SELECT e.modulo_codigo, 'origen' AS relacion,
                 e.clase || '::' || e.metodo AS detalle
            FROM gii.evento e
           WHERE e.codigo IN (SELECT codigo FROM evs)
          UNION ALL
          SELECT t.modulo_codigo, 'llama_a', t.clase || '::' || t.metodo
            FROM gii.evento_llamada l
            JOIN gii.evento t ON t.codigo = l.destino_codigo
           WHERE l.evento_codigo IN (SELECT codigo FROM evs)
          UNION ALL
          SELECT o.modulo_codigo, 'llamado_por', o.clase || '::' || o.metodo
            FROM gii.evento_llamada l
            JOIN gii.evento o ON o.codigo = l.evento_codigo
           WHERE l.destino_codigo IN (SELECT codigo FROM evs)
          UNION ALL
          SELECT r.origen_codigo, 'escribe_tabla', r.destino_codigo
            FROM gii.relacion r
           WHERE r.origen_tipo = 'modulo'
             AND r.tipo_relacion = 'escribe'
             AND r.activo
             AND r.destino_codigo IN (
                 SELECT artefacto_codigo FROM arts WHERE tipo = 'escribe')
          UNION ALL
          SELECT r.origen_codigo, 'lee_tabla', r.destino_codigo
            FROM gii.relacion r
           WHERE r.origen_tipo = 'modulo'
             AND r.tipo_relacion = 'lee'
             AND r.activo
             AND r.destino_codigo IN (
                 SELECT artefacto_codigo FROM arts WHERE tipo = 'lee')
       ),
       dep AS (
          SELECT r.origen_codigo AS modulo_codigo,
                 'depende_de' AS relacion,
                 m.nombre AS detalle
            FROM gii.relacion r
            JOIN gii.modulo m ON m.codigo = r.destino_codigo
           WHERE r.origen_tipo = 'modulo'
             AND r.destino_tipo = 'modulo'
             AND r.tipo_relacion = 'depende_de'
             AND r.activo
             AND r.destino_codigo IN (SELECT modulo_codigo FROM rel)
       )
       SELECT r.modulo_codigo,
              m.nombre AS modulo,
              r.relacion,
              string_agg(DISTINCT r.detalle, ', ') AS detalle
         FROM (SELECT * FROM rel UNION ALL SELECT * FROM dep) r
         JOIN gii.modulo m ON m.codigo = r.modulo_codigo
        GROUP BY r.modulo_codigo, m.nombre, r.relacion
        ORDER BY r.modulo_codigo, r.relacion`,
      [param],
    );

    const procesos = await this.dataSource.query(
      `WITH RECURSIVE evs AS (
          ${seed}
          UNION
          SELECT l.destino_codigo
            FROM evs e
            JOIN gii.evento_llamada l ON l.evento_codigo = e.codigo
       ),
       procs AS (
          SELECT ev.clase_codigo, 'directo' AS relacion
            FROM evs e
            JOIN gii.evento ev ON ev.codigo = e.codigo
          UNION ALL
          SELECT o.clase_codigo, 'invoca'
            FROM gii.evento_llamada l
            JOIN gii.evento o ON o.codigo = l.evento_codigo
           WHERE l.destino_codigo IN (SELECT codigo FROM evs)
          UNION ALL
          SELECT t.clase_codigo, 'invocado'
            FROM gii.evento_llamada l
            JOIN gii.evento t ON t.codigo = l.destino_codigo
           WHERE l.evento_codigo IN (SELECT codigo FROM evs)
       )
       SELECT p.codigo,
              p.nombre,
              p.modulo_codigo,
              m.nombre AS modulo,
              string_agg(DISTINCT pr.relacion, ', ') AS relaciones
         FROM procs pr
         JOIN gii.proceso_clase pc ON pc.clase_codigo = pr.clase_codigo
         JOIN gii.proceso p ON p.codigo = pc.proceso_codigo
         JOIN gii.modulo m ON m.codigo = p.modulo_codigo
        GROUP BY p.codigo, p.nombre, p.modulo_codigo, m.nombre
        ORDER BY p.modulo_codigo, p.nombre`,
      [param],
    );

    return { relaciones, procesos };
  }

  /** Escenarios de regresion que cubren el modulo. */
  async escenarios(modulo: string, limite = 30): Promise<GiiEscenario[]> {
    const lim = Math.min(100, Math.max(1, Number(limite ?? 30)));
    return this.dataSource.query(
      `SELECT DISTINCT e.codigo, e.titulo, e.tipo, e.prioridad
         FROM gii.escenario e
         JOIN gii.escenario_cobertura ec ON ec.escenario_codigo = e.codigo
        WHERE ec.nodo_tipo = 'modulo' AND ec.nodo_codigo = $1
        ORDER BY e.prioridad, e.codigo
        LIMIT $2`,
      [modulo, lim],
    );
  }

  /* ==================== Fase 2: incidencias de Soporte ==================== */

  /** Tickets de Soporte con el avance de su checklist. */
  async incidencias(dto: {
    texto?: string;
    limite?: number;
  }): Promise<GiiIncidencia[]> {
    const q = filtro(dto.texto);
    const lim = Math.min(200, Math.max(1, Number(dto.limite ?? 50)));
    return this.dataSource.query(
      `SELECT t.id,
              t.number,
              t.title,
              t.state::text AS estado,
              t.mantis_issue_id,
              t.client_name,
              t.created_at,
              i.id AS incidente_id,
              i.modulo_codigo,
              COALESCE(v.impactos_obligatorios, 0)::int AS total,
              COALESCE(v.pendientes, 0)::int           AS pendientes,
              COALESCE(v.probados, 0)::int             AS probados,
              COALESCE(v.descartados, 0)::int          AS descartados,
              COALESCE(v.pct_avance, 0)::float8        AS pct_avance
         FROM sigespweb.tickets t
         LEFT JOIN LATERAL (
           SELECT x.*
             FROM gii.incidente x
            WHERE x.mantis_id = t.mantis_issue_id::text
               OR x.ticket_id = t.id
            ORDER BY (x.mantis_id = t.mantis_issue_id::text) DESC NULLS LAST
            LIMIT 1
         ) i ON true
         LEFT JOIN gii.v_cumplimiento v ON v.incidente_id = i.id
        WHERE ($1::text IS NULL
               OR t.number ILIKE '%' || $1 || '%'
               OR t.title ILIKE '%' || $1 || '%')
        ORDER BY t.created_at DESC
        LIMIT $2`,
      [q, lim],
    );
  }

  /** Ticket de Soporte con su ficha de impacto. */
  async fichaTicket(id: number): Promise<{
    ticket: GiiTicketFicha;
    impactos: GiiImpacto[];
  }> {
    const filas = await this.dataSource.query(
      `SELECT t.id,
              t.number,
              t.title,
              t.description AS descripcion,
              t.state::text AS estado,
              t.mantis_issue_id,
              t.client_name,
              t.requester_name,
              t.created_at,
              i.id AS incidente_id,
              i.resumen,
              i.modulo_codigo,
              i.artefacto_raiz_tipo,
              i.artefacto_raiz_codigo,
              COALESCE(v.impactos_obligatorios, 0)::int AS total,
              COALESCE(v.pendientes, 0)::int           AS pendientes,
              COALESCE(v.probados, 0)::int             AS probados,
              COALESCE(v.descartados, 0)::int          AS descartados,
              COALESCE(v.pct_avance, 0)::float8        AS pct_avance
         FROM sigespweb.tickets t
         LEFT JOIN LATERAL (
           SELECT x.*
             FROM gii.incidente x
            WHERE x.mantis_id = t.mantis_issue_id::text
               OR x.ticket_id = t.id
            ORDER BY (x.mantis_id = t.mantis_issue_id::text) DESC NULLS LAST
            LIMIT 1
         ) i ON true
         LEFT JOIN gii.v_cumplimiento v ON v.incidente_id = i.id
        WHERE t.id = $1`,
      [id],
    );

    if (!filas.length) {
      throw new NotFoundException(`Ticket ${id} no encontrado`);
    }

    const ticket = filas[0] as GiiTicketFicha;
    let impactos: GiiImpacto[] = [];

    if (ticket.incidente_id) {
      impactos = await this.dataSource.query(
        `SELECT imp.id,
                imp.nodo_tipo,
                imp.nodo_codigo,
                COALESCE(m.nombre, c.nombre, ar.referencia, imp.nodo_codigo) AS nodo,
                imp.regla_codigo,
                imp.profundidad,
                imp.obligatorio,
                imp.estado,
                imp.justificacion,
                (SELECT count(*) FROM gii.escenario_cobertura ec
                  WHERE ec.nodo_tipo = imp.nodo_tipo
                    AND ec.nodo_codigo = imp.nodo_codigo)::int AS escenarios
           FROM gii.impacto imp
           LEFT JOIN gii.modulo m    ON imp.nodo_tipo = 'modulo'    AND m.codigo = imp.nodo_codigo
           LEFT JOIN gii.clase c     ON imp.nodo_tipo = 'clase'     AND c.codigo = imp.nodo_codigo
           LEFT JOIN gii.artefacto ar ON imp.nodo_tipo = 'artefacto' AND ar.codigo = imp.nodo_codigo
          WHERE imp.incidente_id = $1
          ORDER BY imp.obligatorio DESC, imp.profundidad, nodo`,
        [ticket.incidente_id],
      );
    }

    return { ticket, impactos };
  }

  /** Genera y guarda el checklist de un ticket a partir del nodo elegido. */
  async generarChecklistTicket(
    id: number,
    dto: {
      evento?: string;
      proceso?: string;
      clase?: string;
      modulo?: string;
      profundidad?: number;
    },
  ): Promise<{ incidente_id: number; generados: number; checklist: GiiChecklistItem[] }> {
    const ticket = await this.dataSource.query(
      'SELECT id FROM sigespweb.tickets WHERE id = $1',
      [id],
    );
    if (!ticket.length) {
      throw new NotFoundException(`Ticket ${id} no encontrado`);
    }

    const { checklist } = await this.checklist(dto);
    const modulo = await this.resolverModulo(dto);
    const raiz = await this.resolverRaiz(dto, modulo);

    const incidente = await this.dataSource.query(
      `INSERT INTO gii.incidente
         (mantis_id, ticket_id, origen, resumen, descripcion, modulo_codigo,
          fecha_reporte, artefacto_raiz_tipo, artefacto_raiz_codigo)
       SELECT COALESCE(t.mantis_issue_id::text, 'SOPORTE-' || t.id),
              t.id,
              'soporte',
              t.title,
              t.description,
              $2,
              t.created_at::date,
              $3,
              $4
         FROM sigespweb.tickets t
        WHERE t.id = $1
       ON CONFLICT (mantis_id) DO UPDATE
         SET ticket_id = EXCLUDED.ticket_id,
             origen = 'soporte',
             modulo_codigo = COALESCE(EXCLUDED.modulo_codigo, gii.incidente.modulo_codigo),
             artefacto_raiz_tipo = EXCLUDED.artefacto_raiz_tipo,
             artefacto_raiz_codigo = EXCLUDED.artefacto_raiz_codigo
       RETURNING id`,
      [id, modulo, raiz.tipo, raiz.codigo],
    );

    const incidenteId = incidente[0].id as number;

    if (!checklist.length) {
      return { incidente_id: incidenteId, generados: 0, checklist };
    }

    const insertados = await this.dataSource.query(
      `INSERT INTO gii.impacto
         (incidente_id, nodo_tipo, nodo_codigo, regla_codigo, profundidad,
          obligatorio, estado, justificacion)
       SELECT $1::bigint,
              'modulo',
              x.codigo,
              x.regla,
              x.profundidad,
              true,
              'pendiente',
              'Sugerido por el grafo'
         FROM unnest($2::text[], $3::text[], $4::int[]) AS x(codigo, regla, profundidad)
       ON CONFLICT (incidente_id, nodo_tipo, nodo_codigo) DO NOTHING
       RETURNING id`,
      [
        incidenteId,
        checklist.map((c) => c.modulo_codigo),
        checklist.map((c) => c.regla),
        checklist.map((c) => c.profundidad),
      ],
    );

    return {
      incidente_id: incidenteId,
      generados: insertados.length,
      checklist,
    };
  }

  /** Marca un impacto como probado, descartado o pendiente. */
  async actualizarImpacto(
    id: number,
    dto: { estado: string; justificacion?: string },
    login: string,
  ): Promise<{ id: number; estado: string; justificacion: string | null }> {
    const permitidos = ['pendiente', 'probado', 'descartado', 'no_aplica'];
    if (!permitidos.includes(dto.estado)) {
      throw new BadRequestException(
        `Estado invalido. Use: ${permitidos.join(', ')}`,
      );
    }

    const justificacion = (dto.justificacion ?? '').trim();
    if (dto.estado === 'descartado' && justificacion.length < 15) {
      throw new BadRequestException(
        'Para descartar un modulo la justificacion debe tener al menos 15 caracteres',
      );
    }

    const resultado = await this.dataSource.query(
      `UPDATE gii.impacto
          SET estado = $2,
              justificacion = $3,
              confirmado_por = $4,
              actualizado_en = now()
        WHERE id = $1
        RETURNING id, estado, justificacion`,
      [id, dto.estado, justificacion === '' ? null : justificacion, login || null],
    );

    // TypeORM devuelve [filas, afectadas] en UPDATE ... RETURNING.
    const filas = Array.isArray(resultado[0]) ? resultado[0] : resultado;

    if (!filas.length) {
      throw new NotFoundException(`Impacto ${id} no encontrado`);
    }
    return filas[0];
  }

  /** Raiz valida para gii.incidente (modulo|clase|funcionalidad|artefacto). */
  private async resolverRaiz(
    dto: { evento?: string; clase?: string; modulo?: string },
    modulo: string | null,
  ): Promise<{ tipo: string | null; codigo: string | null }> {
    if (dto.clase) return { tipo: 'clase', codigo: dto.clase };

    if (dto.evento) {
      const r = await this.dataSource.query(
        'SELECT clase_codigo FROM gii.evento WHERE codigo = $1',
        [dto.evento],
      );
      if (r[0]?.clase_codigo) {
        return { tipo: 'clase', codigo: r[0].clase_codigo };
      }
    }

    return modulo
      ? { tipo: 'modulo', codigo: modulo }
      : { tipo: null, codigo: null };
  }

  /** Modulo al que pertenece el nodo seleccionado. */
  private async resolverModulo(dto: {
    evento?: string;
    proceso?: string;
    clase?: string;
    modulo?: string;
  }): Promise<string | null> {
    if (dto.modulo) return dto.modulo;

    if (dto.proceso) {
      const r = await this.dataSource.query(
        'SELECT modulo_codigo FROM gii.proceso WHERE codigo = $1',
        [dto.proceso],
      );
      return r[0]?.modulo_codigo ?? null;
    }

    if (dto.clase) {
      const r = await this.dataSource.query(
        'SELECT modulo_codigo FROM gii.evento WHERE clase_codigo = $1 LIMIT 1',
        [dto.clase],
      );
      return r[0]?.modulo_codigo ?? null;
    }

    if (dto.evento) {
      const r = await this.dataSource.query(
        'SELECT modulo_codigo FROM gii.evento WHERE codigo = $1',
        [dto.evento],
      );
      return r[0]?.modulo_codigo ?? null;
    }

    return null;
  }
}
