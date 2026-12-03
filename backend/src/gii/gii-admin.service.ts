import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

const NODOS = ['modulo', 'clase', 'funcionalidad', 'artefacto', 'escenario'];
const RELACIONES = [
  'invoca', 'depende_de', 'comparte_tabla', 'usa', 'escribe', 'lee',
  'recalcula', 'publica_evento', 'extiende', 'requiere_permiso',
];
const FUENTES = ['doc', 'experto', 'mantis', 'codigo'];
const CONFIANZAS = ['alta', 'media', 'baja'];

const filtro = (v?: string): string | null => {
  const t = (v ?? '').trim();
  return t === '' ? null : t;
};

/** TypeORM devuelve [filas, afectadas] en UPDATE/INSERT ... RETURNING. */
const filasDe = (resultado: any): any[] =>
  Array.isArray(resultado?.[0]) ? resultado[0] : resultado ?? [];

export interface GiiRelacionAdmin {
  id: number;
  origen_tipo: string;
  origen_codigo: string;
  origen_nombre: string | null;
  destino_tipo: string;
  destino_codigo: string;
  destino_nombre: string | null;
  tipo_relacion: string;
  justificacion: string | null;
  fuente: string;
  confianza: string;
  activo: boolean;
  objetivo_codigo: string;
  creado_en: string;
}

@Injectable()
export class GiiAdminService {
  constructor(private readonly dataSource: DataSource) {}

  /** Listado paginado de relaciones para curaduria. */
  async relaciones(dto: {
    objetivo?: string;
    tipo_relacion?: string;
    fuente?: string;
    confianza?: string;
    texto?: string;
    pagina?: number;
    limite?: number;
  }): Promise<{
    items: GiiRelacionAdmin[];
    total: number;
    pagina: number;
    limite: number;
  }> {
    const objetivo = filtro(dto.objetivo);
    const tipo = filtro(dto.tipo_relacion);
    const fuente = filtro(dto.fuente);
    const confianza = filtro(dto.confianza);
    const texto = filtro(dto.texto);
    const pagina = Math.max(1, Number(dto.pagina ?? 1));
    const limite = Math.min(200, Math.max(10, Number(dto.limite ?? 50)));
    const offset = (pagina - 1) * limite;

    const where = `
      WHERE ($1::text IS NULL OR r.objetivo_codigo = $1)
        AND ($2::text IS NULL OR r.tipo_relacion = $2)
        AND ($3::text IS NULL OR r.fuente = $3)
        AND ($4::text IS NULL OR r.confianza = $4)
        AND ($5::text IS NULL
             OR r.origen_codigo ILIKE '%' || $5 || '%'
             OR r.destino_codigo ILIKE '%' || $5 || '%'
             OR r.justificacion ILIKE '%' || $5 || '%')`;

    const items = await this.dataSource.query(
      `SELECT r.id, r.origen_tipo, r.origen_codigo, r.destino_tipo,
              r.destino_codigo, r.tipo_relacion, r.justificacion, r.fuente,
              r.confianza, r.activo, r.objetivo_codigo, r.creado_en,
              COALESCE(mo.nombre, co.nombre) AS origen_nombre,
              COALESCE(md.nombre, cd.nombre, ar.referencia) AS destino_nombre
         FROM gii.relacion r
         LEFT JOIN gii.modulo mo ON r.origen_tipo = 'modulo' AND mo.codigo = r.origen_codigo
         LEFT JOIN gii.clase  co ON r.origen_tipo = 'clase'  AND co.codigo = r.origen_codigo
         LEFT JOIN gii.modulo md ON r.destino_tipo = 'modulo' AND md.codigo = r.destino_codigo
         LEFT JOIN gii.clase  cd ON r.destino_tipo = 'clase'  AND cd.codigo = r.destino_codigo
         LEFT JOIN gii.artefacto ar ON r.destino_tipo = 'artefacto' AND ar.codigo = r.destino_codigo
        ${where}
        ORDER BY r.id DESC
        LIMIT $6 OFFSET $7`,
      [objetivo, tipo, fuente, confianza, texto, limite, offset],
    );

    const totalRows = await this.dataSource.query(
      `SELECT count(*)::int AS total FROM gii.relacion r ${where}`,
      [objetivo, tipo, fuente, confianza, texto],
    );

    return { items, total: totalRows[0]?.total ?? 0, pagina, limite };
  }

  /** Alta o actualizacion de una relacion (clave natural). */
  async crear(dto: {
    origen_tipo: string;
    origen_codigo: string;
    destino_tipo: string;
    destino_codigo: string;
    tipo_relacion: string;
    justificacion?: string;
    fuente?: string;
    confianza?: string;
    objetivo?: string;
  }): Promise<GiiRelacionAdmin> {
    this.validar(dto);
    await this.validarExistencia(
      dto.origen_tipo,
      dto.origen_codigo,
      dto.destino_tipo,
      dto.destino_codigo,
    );

    const resultado = await this.dataSource.query(
      `INSERT INTO gii.relacion
         (origen_tipo, origen_codigo, destino_tipo, destino_codigo,
          tipo_relacion, justificacion, fuente, confianza, activo, objetivo_codigo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, $9)
       ON CONFLICT (origen_tipo, origen_codigo, destino_tipo, destino_codigo, tipo_relacion)
       DO UPDATE SET
         justificacion = EXCLUDED.justificacion,
         fuente = EXCLUDED.fuente,
         confianza = EXCLUDED.confianza,
         activo = true,
         objetivo_codigo = EXCLUDED.objetivo_codigo
       RETURNING *`,
      [
        dto.origen_tipo,
        dto.origen_codigo,
        dto.destino_tipo,
        dto.destino_codigo,
        dto.tipo_relacion,
        filtro(dto.justificacion),
        dto.fuente ?? 'experto',
        dto.confianza ?? 'media',
        dto.objetivo ?? 'SIGESP-ERP-V3',
      ],
    );

    return filasDe(resultado)[0];
  }

  /** Actualiza confianza, fuente, justificacion o baja logica. */
  async actualizar(
    id: number,
    dto: {
      justificacion?: string;
      fuente?: string;
      confianza?: string;
      activo?: boolean;
    },
  ): Promise<GiiRelacionAdmin> {
    if (dto.fuente && !FUENTES.includes(dto.fuente)) {
      throw new BadRequestException(`Fuente invalida. Use: ${FUENTES.join(', ')}`);
    }
    if (dto.confianza && !CONFIANZAS.includes(dto.confianza)) {
      throw new BadRequestException(
        `Confianza invalida. Use: ${CONFIANZAS.join(', ')}`,
      );
    }

    const resultado = await this.dataSource.query(
      `UPDATE gii.relacion
          SET justificacion = COALESCE($2, justificacion),
              fuente = COALESCE($3, fuente),
              confianza = COALESCE($4, confianza),
              activo = COALESCE($5, activo)
        WHERE id = $1
        RETURNING *`,
      [
        id,
        dto.justificacion === undefined ? null : filtro(dto.justificacion),
        filtro(dto.fuente),
        filtro(dto.confianza),
        dto.activo === undefined ? null : dto.activo,
      ],
    );

    const filas = filasDe(resultado);
    if (!filas.length) {
      throw new NotFoundException(`Relacion ${id} no encontrada`);
    }
    return filas[0];
  }

  /** Exporta todas las relaciones del objetivo en CSV editable. */
  async exportar(objetivo?: string): Promise<{ csv: string; filas: number }> {
    const filas = await this.dataSource.query(
      `SELECT origen_tipo, origen_codigo, destino_tipo, destino_codigo,
              tipo_relacion, justificacion, fuente, confianza, activo
         FROM gii.relacion
        WHERE ($1::text IS NULL OR objetivo_codigo = $1)
        ORDER BY id`,
      [filtro(objetivo)],
    );

    const columnas = [
      'origen_tipo', 'origen_codigo', 'destino_tipo', 'destino_codigo',
      'tipo_relacion', 'justificacion', 'fuente', 'confianza', 'activo',
    ];
    const esc = (v: unknown): string => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const lineas = [
      columnas.join(','),
      ...filas.map((f: any) => columnas.map((c) => esc(f[c])).join(',')),
    ];

    return { csv: lineas.join('\r\n'), filas: filas.length };
  }

  /** Importa relaciones desde CSV (curaduria masiva). */
  async importar(csv: string): Promise<{
    leidas: number;
    insertadas: number;
    actualizadas: number;
    errores: string[];
  }> {
    const filas = this.parseCsv(csv);
    if (!filas.length) {
      throw new BadRequestException('El CSV no contiene filas');
    }
    if (filas.length > 5000) {
      throw new BadRequestException('Maximo 5000 relaciones por importacion');
    }

    const errores: string[] = [];
    let insertadas = 0;
    let actualizadas = 0;
    const existentes = await this.codigosExistentes();

    await this.dataSource.transaction(async (manager) => {
      for (let i = 0; i < filas.length; i++) {
        const f = filas[i];
        const linea = i + 2;

        try {
          this.validar(f);
          this.validarExistenciaCon(f, existentes);
        } catch (e: any) {
          errores.push(`Linea ${linea}: ${e.message}`);
          continue;
        }

        const resultado = await manager.query(
          `INSERT INTO gii.relacion
             (origen_tipo, origen_codigo, destino_tipo, destino_codigo,
              tipo_relacion, justificacion, fuente, confianza, activo, objetivo_codigo)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (origen_tipo, origen_codigo, destino_tipo, destino_codigo, tipo_relacion)
           DO UPDATE SET
             justificacion = EXCLUDED.justificacion,
             fuente = EXCLUDED.fuente,
             confianza = EXCLUDED.confianza,
             activo = EXCLUDED.activo
           RETURNING (xmax = 0) AS nueva`,
          [
            f.origen_tipo,
            f.origen_codigo,
            f.destino_tipo,
            f.destino_codigo,
            f.tipo_relacion,
            filtro(f.justificacion),
            f.fuente || 'experto',
            f.confianza || 'media',
            this.aBooleano(f.activo, true),
            f.objetivo || 'SIGESP-ERP-V3',
          ],
        );

        const fila = filasDe(resultado)[0];
        if (fila?.nueva) insertadas++;
        else actualizadas++;
      }
    });

    return { leidas: filas.length, insertadas, actualizadas, errores };
  }

  /** Estado del grafo por objetivo. */
  async estado(): Promise<any[]> {
    return this.dataSource.query(
      `SELECT o.codigo, o.nombre, o.version, o.activo,
              (SELECT count(*) FROM gii.modulo m WHERE m.objetivo_codigo = o.codigo)::int   AS modulos,
              (SELECT count(*) FROM gii.proceso p WHERE p.objetivo_codigo = o.codigo)::int  AS procesos,
              (SELECT count(*) FROM gii.evento e WHERE e.objetivo_codigo = o.codigo)::int   AS eventos,
              (SELECT count(*) FROM gii.evento e
                WHERE e.objetivo_codigo = o.codigo
                  AND cardinality(e.tablas_escritas) > 0)::int                              AS escrituras,
              (SELECT count(*) FROM gii.relacion r WHERE r.objetivo_codigo = o.codigo)::int AS relaciones,
              (SELECT max(r.creado_en) FROM gii.relacion r
                WHERE r.objetivo_codigo = o.codigo)                                          AS ultima_relacion
         FROM gii.objetivo o
        ORDER BY o.codigo`,
    );
  }

  /* ------------------------------------------------------------------ */

  private async codigosExistentes(): Promise<Set<string>> {
    const filas = await this.dataSource.query(
      `SELECT 'modulo' AS tipo, codigo FROM gii.modulo
       UNION ALL SELECT 'clase', codigo FROM gii.clase
       UNION ALL SELECT 'artefacto', codigo FROM gii.artefacto
       UNION ALL SELECT 'funcionalidad', codigo FROM gii.funcionalidad
       UNION ALL SELECT 'escenario', codigo FROM gii.escenario`,
    );
    return new Set(filas.map((f: any) => `${f.tipo}:${f.codigo}`));
  }

  private validarExistenciaCon(f: any, existentes: Set<string>): void {
    if (!existentes.has(`${f.origen_tipo}:${f.origen_codigo}`)) {
      throw new BadRequestException(
        `origen no existe: ${f.origen_tipo} ${f.origen_codigo}`,
      );
    }
    if (!existentes.has(`${f.destino_tipo}:${f.destino_codigo}`)) {
      throw new BadRequestException(
        `destino no existe: ${f.destino_tipo} ${f.destino_codigo}`,
      );
    }
  }

  private async validarExistencia(
    origen_tipo: string,
    origen_codigo: string,
    destino_tipo: string,
    destino_codigo: string,
  ): Promise<void> {
    const existentes = await this.codigosExistentes();
    this.validarExistenciaCon(
      { origen_tipo, origen_codigo, destino_tipo, destino_codigo },
      existentes,
    );
  }

  private validar(f: any): void {
    if (!NODOS.includes(f.origen_tipo)) {
      throw new BadRequestException(`origen_tipo invalido: ${f.origen_tipo}`);
    }
    if (!NODOS.includes(f.destino_tipo)) {
      throw new BadRequestException(`destino_tipo invalido: ${f.destino_tipo}`);
    }
    if (!f.origen_codigo || !f.destino_codigo) {
      throw new BadRequestException('origen_codigo y destino_codigo son obligatorios');
    }
    if (!RELACIONES.includes(f.tipo_relacion)) {
      throw new BadRequestException(`tipo_relacion invalido: ${f.tipo_relacion}`);
    }
    if (f.fuente && !FUENTES.includes(f.fuente)) {
      throw new BadRequestException(`fuente invalida: ${f.fuente}`);
    }
    if (f.confianza && !CONFIANZAS.includes(f.confianza)) {
      throw new BadRequestException(`confianza invalida: ${f.confianza}`);
    }
  }

  private aBooleano(v: unknown, def: boolean): boolean {
    if (v === undefined || v === null || v === '') return def;
    return ['true', 't', '1', 'si', 'sí'].includes(String(v).toLowerCase());
  }

  private parseCsv(texto: string): any[] {
    let t = texto;
    if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);

    const filas: string[][] = [];
    let fila: string[] = [];
    let campo = '';
    let comillas = false;

    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (comillas) {
        if (c === '"') {
          if (t[i + 1] === '"') {
            campo += '"';
            i++;
          } else {
            comillas = false;
          }
        } else {
          campo += c;
        }
        continue;
      }
      if (c === '"') {
        comillas = true;
      } else if (c === ',') {
        fila.push(campo);
        campo = '';
      } else if (c === '\n') {
        fila.push(campo);
        campo = '';
        if (fila.length > 1 || fila[0] !== '') filas.push(fila);
        fila = [];
      } else if (c !== '\r') {
        campo += c;
      }
    }
    if (campo !== '' || fila.length) {
      fila.push(campo);
      filas.push(fila);
    }

    const encabezado = filas.shift();
    if (!encabezado) return [];
    return filas.map((valores) => {
      const obj: any = {};
      encabezado.forEach((nombre, i) => {
        obj[nombre.trim()] = valores[i] !== undefined ? valores[i] : '';
      });
      return obj;
    });
  }
}
