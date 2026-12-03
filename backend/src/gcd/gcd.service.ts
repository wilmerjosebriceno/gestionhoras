import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MantisClientService } from '../mantis/mantis-client.service';
import {
  ActualizarCambioDto,
  ActualizarModuloDto,
  ActualizarPersonaDto,
  ActualizarProcesoDto,
  ActualizarVersionDto,
  CrearCambioDto,
  CrearModuloDto,
  CrearPersonaDto,
  CrearProcesoDto,
  CrearRolDto,
  CrearVersionDto,
  GuardarDocumentacionDto,
  QueryCambioDto,
  QueryDocumentacionDto,
  QueryVersionDto,
  TransicionDto,
} from './dto/gcd.dto';

export interface UsuarioGestor {
  sub: string;
  login: string;
  adminUser: number;
}

/** Normaliza para columnas nullable: '' -> null; undefined se mantiene undefined. */
const nz = (v: unknown): unknown => (v === undefined ? undefined : v === '' ? null : v);

interface ReglaTransicion {
  desde: string[];
  hasta: string;
  valida?: 'tester' | 'gerencia';
}

@Injectable()
export class GcdService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly mantis: MantisClientService,
  ) {}

  private readonly TRANSICIONES: Record<string, ReglaTransicion> = {
    iniciar_desarrollo: { desde: ['borrador'], hasta: 'en_desarrollo' },
    enviar_pruebas: { desde: ['en_desarrollo'], hasta: 'en_pruebas' },
    aprobar_tester: { desde: ['en_pruebas'], hasta: 'validado_tester', valida: 'tester' },
    rechazar_tester: { desde: ['en_pruebas'], hasta: 'en_desarrollo', valida: 'tester' },
    aprobar_gerencia: { desde: ['validado_tester'], hasta: 'validado_gerencia', valida: 'gerencia' },
    rechazar_gerencia: { desde: ['validado_tester'], hasta: 'en_desarrollo', valida: 'gerencia' },
    documentar: { desde: ['validado_gerencia'], hasta: 'documentado' },
    publicar: { desde: ['documentado'], hasta: 'publicado' },
    cerrar: { desde: ['publicado'], hasta: 'cerrado' },
    reabrir: {
      desde: ['en_desarrollo', 'en_pruebas', 'validado_tester', 'validado_gerencia', 'documentado', 'publicado'],
      hasta: 'en_desarrollo',
    },
  };

  /** Resuelve la persona asociada al usuario autenticado (por id_usuario). */
  private async resolverPersona(actor?: UsuarioGestor): Promise<{ id: number | null; nombre: string }> {
    if (actor?.sub) {
      const filas = await this.dataSource.query(
        `SELECT id_persona, nombre FROM gcd.persona WHERE id_usuario = $1 AND activo LIMIT 1`,
        [actor.sub],
      );
      if (filas.length) return { id: filas[0].id_persona, nombre: filas[0].nombre };
    }
    return { id: null, nombre: actor?.login || 'Sistema' };
  }

  /* ==================== Catálogos para selects ==================== */

  async catalogos() {
    const [modulos, procesos, personas, roles, versiones] = await Promise.all([
      this.listarModulos(),
      this.listarProcesos(),
      this.listarPersonas(),
      this.listarRoles(),
      this.listarVersiones({}),
    ]);
    return { modulos, procesos, personas, roles, versiones };
  }

  /* ==================== Módulos ==================== */

  async listarModulos() {
    return this.dataSource.query(
      `SELECT id_modulo, codigo, nombre, descripcion, activo
         FROM gcd.modulo WHERE activo = TRUE ORDER BY nombre`,
    );
  }

  async crearModulo(dto: CrearModuloDto) {
    const filas = await this.dataSource.query(
      `INSERT INTO gcd.modulo (codigo, nombre, descripcion)
       VALUES ($1,$2,$3) RETURNING id_modulo`,
      [dto.codigo.trim().toUpperCase(), dto.nombre.trim(), nz(dto.descripcion)],
    );
    return { id_modulo: filas[0].id_modulo };
  }

  async actualizarModulo(id: number, dto: ActualizarModuloDto) {
    const campos: string[] = [];
    const val: unknown[] = [];
    const set = (col: string, v: unknown) => {
      if (v === undefined) return;
      val.push(v);
      campos.push(`${col} = $${val.length}`);
    };
    set('codigo', dto.codigo?.trim().toUpperCase());
    set('nombre', dto.nombre?.trim());
    set('descripcion', dto.descripcion === undefined ? undefined : nz(dto.descripcion));
    set('activo', dto.activo);
    if (!campos.length) return { ok: true };
    val.push(id);
    await this.dataSource.query(
      `UPDATE gcd.modulo SET ${campos.join(', ')}, updated_at = NOW() WHERE id_modulo = $${val.length}`,
      val,
    );
    return { ok: true };
  }

  async eliminarModulo(id: number) {
    await this.dataSource.query(`UPDATE gcd.modulo SET activo = FALSE, updated_at = NOW() WHERE id_modulo = $1`, [id]);
    return { ok: true };
  }

  /* ==================== Procesos ==================== */

  async listarProcesos(idModulo?: number) {
    const cond = idModulo ? 'WHERE p.activo = TRUE AND p.id_modulo = $1' : 'WHERE p.activo = TRUE';
    const val = idModulo ? [idModulo] : [];
    return this.dataSource.query(
      `SELECT p.id_proceso, p.id_modulo, p.codigo, p.nombre, p.descripcion, p.activo,
              m.nombre AS modulo_nombre
         FROM gcd.proceso p
         JOIN gcd.modulo m ON m.id_modulo = p.id_modulo
         ${cond} ORDER BY m.nombre, p.nombre`,
      val,
    );
  }

  async crearProceso(dto: CrearProcesoDto) {
    const filas = await this.dataSource.query(
      `INSERT INTO gcd.proceso (id_modulo, codigo, nombre, descripcion)
       VALUES ($1,$2,$3,$4) RETURNING id_proceso`,
      [dto.idModulo, dto.codigo.trim().toUpperCase(), dto.nombre.trim(), nz(dto.descripcion)],
    );
    return { id_proceso: filas[0].id_proceso };
  }

  async actualizarProceso(id: number, dto: ActualizarProcesoDto) {
    const campos: string[] = [];
    const val: unknown[] = [];
    const set = (col: string, v: unknown) => {
      if (v === undefined) return;
      val.push(v);
      campos.push(`${col} = $${val.length}`);
    };
    set('id_modulo', dto.idModulo);
    set('codigo', dto.codigo?.trim().toUpperCase());
    set('nombre', dto.nombre?.trim());
    set('descripcion', dto.descripcion === undefined ? undefined : nz(dto.descripcion));
    set('activo', dto.activo);
    if (!campos.length) return { ok: true };
    val.push(id);
    await this.dataSource.query(
      `UPDATE gcd.proceso SET ${campos.join(', ')}, updated_at = NOW() WHERE id_proceso = $${val.length}`,
      val,
    );
    return { ok: true };
  }

  async eliminarProceso(id: number) {
    await this.dataSource.query(`UPDATE gcd.proceso SET activo = FALSE, updated_at = NOW() WHERE id_proceso = $1`, [id]);
    return { ok: true };
  }

  /* ==================== Personas ==================== */

  async listarPersonas() {
    return this.dataSource.query(
      `SELECT p.id_persona, p.id_usuario, p.nombre, p.correo, p.cargo, p.activo,
              COALESCE(array_agg(r.id_rol) FILTER (WHERE r.id_rol IS NOT NULL), '{}') AS roles,
              COALESCE(array_agg(r.codigo) FILTER (WHERE r.codigo IS NOT NULL), '{}') AS roles_codigo
         FROM gcd.persona p
         LEFT JOIN gcd.persona_rol pr ON pr.id_persona = p.id_persona
         LEFT JOIN gcd.rol r ON r.id_rol = pr.id_rol
        WHERE p.activo = TRUE
        GROUP BY p.id_persona
        ORDER BY p.nombre`,
    );
  }

  async crearPersona(dto: CrearPersonaDto) {
    const filas = await this.dataSource.query(
      `INSERT INTO gcd.persona (id_usuario, nombre, correo, cargo)
       VALUES ($1,$2,$3,$4) RETURNING id_persona`,
      [nz(dto.idUsuario), dto.nombre.trim(), nz(dto.correo), nz(dto.cargo)],
    );
    const id = filas[0].id_persona;
    await this.guardarRolesPersona(id, dto.roles);
    return { id_persona: id };
  }

  async actualizarPersona(id: number, dto: ActualizarPersonaDto) {
    const campos: string[] = [];
    const val: unknown[] = [];
    const set = (col: string, v: unknown) => {
      if (v === undefined) return;
      val.push(v);
      campos.push(`${col} = $${val.length}`);
    };
    set('id_usuario', dto.idUsuario === undefined ? undefined : nz(dto.idUsuario));
    set('nombre', dto.nombre?.trim());
    set('correo', dto.correo === undefined ? undefined : nz(dto.correo));
    set('cargo', dto.cargo === undefined ? undefined : nz(dto.cargo));
    set('activo', dto.activo);
    if (campos.length) {
      val.push(id);
      await this.dataSource.query(
        `UPDATE gcd.persona SET ${campos.join(', ')}, updated_at = NOW() WHERE id_persona = $${val.length}`,
        val,
      );
    }
    if (dto.roles !== undefined) await this.guardarRolesPersona(id, dto.roles);
    return { ok: true };
  }

  async eliminarPersona(id: number) {
    await this.dataSource.query(`UPDATE gcd.persona SET activo = FALSE, updated_at = NOW() WHERE id_persona = $1`, [id]);
    return { ok: true };
  }

  private async guardarRolesPersona(idPersona: number, roles?: number[]) {
    await this.dataSource.query(`DELETE FROM gcd.persona_rol WHERE id_persona = $1`, [idPersona]);
    for (const idRol of roles || []) {
      await this.dataSource.query(
        `INSERT INTO gcd.persona_rol (id_persona, id_rol) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [idPersona, idRol],
      );
    }
  }

  /* ==================== Roles ==================== */

  async listarRoles() {
    return this.dataSource.query(`SELECT id_rol, codigo, nombre, activo FROM gcd.rol ORDER BY nombre`);
  }

  async crearRol(dto: CrearRolDto) {
    const filas = await this.dataSource.query(
      `INSERT INTO gcd.rol (codigo, nombre) VALUES ($1,$2)
       ON CONFLICT (codigo) DO UPDATE SET nombre = EXCLUDED.nombre RETURNING id_rol`,
      [dto.codigo.trim().toUpperCase(), dto.nombre.trim()],
    );
    return { id_rol: filas[0].id_rol };
  }

  /* ==================== Versiones ==================== */

  async listarVersiones(f: QueryVersionDto) {
    const cond: string[] = [];
    const val: unknown[] = [];
    if (f.estado) {
      val.push(f.estado);
      cond.push(`v.estado = $${val.length}::gcd.estado_version`);
    }
    const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
    return this.dataSource.query(
      `SELECT v.*,
              (SELECT COUNT(*) FROM gcd.cambio c WHERE c.id_version = v.id_version AND c.activo)::int AS cambios,
              (SELECT COUNT(*) FROM gcd.cambio c WHERE c.id_version = v.id_version AND c.activo AND c.estado = 'cerrado')::int AS cerrados
         FROM gcd.version v ${where}
        ORDER BY v.numero DESC`,
      val,
    );
  }

  async obtenerVersion(id: number) {
    const filas = await this.dataSource.query(
      `SELECT v.*,
              (SELECT COUNT(*) FROM gcd.cambio c WHERE c.id_version = v.id_version AND c.activo)::int AS cambios
         FROM gcd.version v WHERE v.id_version = $1`,
      [id],
    );
    if (!filas.length) throw new NotFoundException(`Versión ${id} no encontrada`);
    return filas[0];
  }

  async siguienteNumeroVersion() {
    const anio = new Date().getFullYear();
    const filas = await this.dataSource.query(
      `SELECT numero FROM gcd.version WHERE numero LIKE $1 ORDER BY numero DESC LIMIT 1`,
      [`R${anio}.%`],
    );
    let n = 0;
    if (filas.length) {
      const m = String(filas[0].numero).match(/\.(\d+)$/);
      n = m ? parseInt(m[1], 10) : 0;
    }
    return { numero: `R${anio}.${String(n + 1).padStart(2, '0')}` };
  }

  async crearVersion(dto: CrearVersionDto, actor?: UsuarioGestor) {
    const filas = await this.dataSource.query(
      `INSERT INTO gcd.version (numero, nombre, descripcion, fecha_planificada, estado, creada_por)
       VALUES ($1,$2,$3,$4::date, COALESCE($5,'planificada')::gcd.estado_version, $6)
       RETURNING id_version`,
      [dto.numero.trim(), nz(dto.nombre), nz(dto.descripcion), nz(dto.fechaPlanificada), nz(dto.estado), actor?.login || null],
    );
    return this.obtenerVersion(filas[0].id_version);
  }

  async actualizarVersion(id: number, dto: ActualizarVersionDto) {
    await this.obtenerVersion(id);
    const campos: string[] = [];
    const val: unknown[] = [];
    const set = (col: string, v: unknown, cast = '') => {
      if (v === undefined) return;
      val.push(v);
      campos.push(`${col} = $${val.length}${cast}`);
    };
    set('numero', dto.numero?.trim());
    set('nombre', dto.nombre === undefined ? undefined : nz(dto.nombre));
    set('descripcion', dto.descripcion === undefined ? undefined : nz(dto.descripcion));
    set('fecha_planificada', nz(dto.fechaPlanificada), '::date');
    set('fecha_publicacion', nz(dto.fechaPublicacion), '::date');
    set('estado', nz(dto.estado), '::gcd.estado_version');
    if (!campos.length) return this.obtenerVersion(id);
    val.push(id);
    await this.dataSource.query(
      `UPDATE gcd.version SET ${campos.join(', ')}, updated_at = NOW() WHERE id_version = $${val.length}`,
      val,
    );
    return this.obtenerVersion(id);
  }

  async eliminarVersion(id: number) {
    const enUso = await this.dataSource.query(
      `SELECT COUNT(*)::int AS total FROM gcd.cambio WHERE id_version = $1 AND activo`,
      [id],
    );
    if (enUso[0]?.total > 0) {
      throw new BadRequestException('No se puede eliminar una versión que tiene cambios asociados.');
    }
    await this.dataSource.query(`DELETE FROM gcd.version WHERE id_version = $1`, [id]);
    return { ok: true };
  }

  /** Publica una versión: cierra sus cambios documentados y fija la fecha. */
  async publicarVersion(id: number, actor?: UsuarioGestor) {
    const version = await this.obtenerVersion(id);
    if (version.estado === 'publicada') {
      throw new BadRequestException(`La versión ${version.numero} ya está publicada.`);
    }
    const persona = await this.resolverPersona(actor);

    await this.dataSource.transaction(async (tx) => {
      const cambios = await tx.query(
        `SELECT id_cambio, codigo, estado FROM gcd.cambio
          WHERE id_version = $1 AND activo AND estado <> 'cerrado'`,
        [id],
      );
      for (const c of cambios) {
        if (c.estado !== 'documentado') {
          throw new BadRequestException(
            `No se puede publicar: el cambio ${c.codigo} está en estado «${c.estado}» y requiere estar «documentado».`,
          );
        }
        await tx.query(
          `UPDATE gcd.cambio SET estado = 'cerrado', fecha_cierre = NOW(), updated_at = NOW() WHERE id_cambio = $1`,
          [c.id_cambio],
        );
        await tx.query(
          `INSERT INTO gcd.bitacora (id_cambio, id_persona, persona_nombre, accion, estado_desde, estado_hasta, comentario)
           VALUES ($1,$2,$3,'publicar_version','documentado','cerrado',$4)`,
          [c.id_cambio, persona.id, persona.nombre, `Publicado en la versión ${version.numero}`],
        );
      }
      await tx.query(
        `UPDATE gcd.version SET estado = 'publicada', fecha_publicacion = CURRENT_DATE, updated_at = NOW() WHERE id_version = $1`,
        [id],
      );
    });
    return this.obtenerVersion(id);
  }

  /** Release Notes en texto plano/markdown de una versión. */
  async releaseNotes(id: number) {
    const version = await this.obtenerVersion(id);
    const cambios = await this.dataSource.query(
      `SELECT c.codigo, c.tipo, c.titulo, c.descripcion, c.caso_mantis,
              m.nombre AS modulo_nombre, pr.nombre AS proceso_nombre,
              d.titulo AS doc_titulo, d.contenido AS doc_contenido
         FROM gcd.cambio c
         LEFT JOIN gcd.modulo m ON m.id_modulo = c.id_modulo
         LEFT JOIN gcd.proceso pr ON pr.id_proceso = c.id_proceso
         LEFT JOIN gcd.documentacion d ON d.id_cambio = c.id_cambio
        WHERE c.id_version = $1 AND c.activo
        ORDER BY c.tipo, c.codigo`,
      [id],
    );
    const lineas: string[] = [
      `# Release Notes — ${version.numero}${version.nombre ? ` ${version.nombre}` : ''}`,
      '',
      version.descripcion ? `${version.descripcion}` : '',
      version.descripcion ? '' : '',
      `Fecha de publicación: ${version.fecha_publicacion || 'Pendiente'}`,
      '',
      `Total de cambios: ${cambios.length}`,
      '',
    ];
    for (const c of cambios) {
      lineas.push(`## ${c.codigo} — ${c.titulo}`);
      lineas.push(`- Tipo: **${c.tipo}**`);
      if (c.modulo_nombre) lineas.push(`- Módulo: ${c.modulo_nombre}`);
      if (c.proceso_nombre) lineas.push(`- Proceso: ${c.proceso_nombre}`);
      if (c.caso_mantis) lineas.push(`- Caso Mantis: #${c.caso_mantis}`);
      if (c.descripcion) lineas.push('', c.descripcion);
      lineas.push('');
    }
    return { version, cambios, texto: lineas.join('\n') };
  }

  /* ==================== Cambios ==================== */

  async listarCambios(f: QueryCambioDto) {
    const cond: string[] = ['c.activo = TRUE'];
    const val: unknown[] = [];
    if (f.search?.trim()) {
      val.push(`%${f.search.trim()}%`);
      cond.push(`(c.codigo ILIKE $${val.length} OR c.titulo ILIKE $${val.length} OR c.caso_mantis ILIKE $${val.length})`);
    }
    if (f.estado) {
      val.push(f.estado);
      cond.push(`c.estado = $${val.length}::gcd.estado_cambio`);
    }
    if (f.tipo) {
      val.push(f.tipo);
      cond.push(`c.tipo = $${val.length}::gcd.tipo_cambio`);
    }
    if (f.idModulo) {
      val.push(f.idModulo);
      cond.push(`c.id_modulo = $${val.length}`);
    }
    if (f.idVersion) {
      val.push(f.idVersion);
      cond.push(`c.id_version = $${val.length}`);
    }
    const limit = Math.min(Math.max(f.limit ?? 50, 1), 200);
    const page = Math.max(f.page ?? 1, 1);
    const offset = (page - 1) * limit;
    val.push(limit, offset);

    const filas = await this.dataSource.query(
      `SELECT c.id_cambio, c.codigo, c.tipo, c.titulo, c.estado, c.prioridad, c.caso_mantis,
              c.id_version, c.id_modulo, c.id_proceso, c.id_desarrollador,
              c.fecha_creacion, c.fecha_cierre,
              m.nombre AS modulo_nombre, pr.nombre AS proceso_nombre,
              v.numero AS version_numero, p.nombre AS desarrollador_nombre,
              (SELECT estado FROM gcd.documentacion d WHERE d.id_cambio = c.id_cambio ORDER BY id_documentacion DESC LIMIT 1) AS doc_estado,
              COUNT(*) OVER () AS total
         FROM gcd.cambio c
         LEFT JOIN gcd.modulo m ON m.id_modulo = c.id_modulo
         LEFT JOIN gcd.proceso pr ON pr.id_proceso = c.id_proceso
         LEFT JOIN gcd.version v ON v.id_version = c.id_version
         LEFT JOIN gcd.persona p ON p.id_persona = c.id_desarrollador
        WHERE ${cond.join(' AND ')}
        ORDER BY c.id_cambio DESC
        LIMIT $${val.length - 1} OFFSET $${val.length}`,
      val,
    );
    const total = filas.length ? Number(filas[0].total) : 0;
    return {
      data: filas.map(({ total: _t, ...x }: any) => x),
      total,
      page,
      limit,
      totalPaginas: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async obtenerCambio(id: number) {
    const filas = await this.dataSource.query(
      `SELECT c.*, m.nombre AS modulo_nombre, pr.nombre AS proceso_nombre,
              v.numero AS version_numero, p.nombre AS desarrollador_nombre
         FROM gcd.cambio c
         LEFT JOIN gcd.modulo m ON m.id_modulo = c.id_modulo
         LEFT JOIN gcd.proceso pr ON pr.id_proceso = c.id_proceso
         LEFT JOIN gcd.version v ON v.id_version = c.id_version
         LEFT JOIN gcd.persona p ON p.id_persona = c.id_desarrollador
        WHERE c.id_cambio = $1`,
      [id],
    );
    if (!filas.length) throw new NotFoundException(`Cambio ${id} no encontrado`);
    const [validaciones, documentacion, bitacora] = await Promise.all([
      this.dataSource.query(
        `SELECT * FROM gcd.validacion WHERE id_cambio = $1 ORDER BY id_validacion`,
        [id],
      ),
      this.dataSource.query(
        `SELECT * FROM gcd.documentacion WHERE id_cambio = $1 ORDER BY id_documentacion DESC`,
        [id],
      ),
      this.dataSource.query(
        `SELECT * FROM gcd.bitacora WHERE id_cambio = $1 ORDER BY id_bitacora DESC`,
        [id],
      ),
    ]);
    return { ...filas[0], validaciones, documentacion, bitacora };
  }

  async crearCambio(dto: CrearCambioDto, actor?: UsuarioGestor) {
    const filas = await this.dataSource.query(
      `INSERT INTO gcd.cambio
         (id_version, id_modulo, id_proceso, tipo, titulo, descripcion, objetivo,
          condiciones_previas, condiciones_posteriores, prioridad, id_desarrollador,
          caso_mantis, creado_por, estado)
       VALUES ($1,$2,$3, COALESCE($4,'mejora')::gcd.tipo_cambio, $5, $6, $7, $8, $9,
               COALESCE($10,'media')::gcd.prioridad, $11, $12, $13, 'borrador')
       RETURNING id_cambio`,
      [
        nz(dto.idVersion), nz(dto.idModulo), nz(dto.idProceso), nz(dto.tipo),
        dto.titulo.trim(), nz(dto.descripcion), nz(dto.objetivo),
        nz(dto.condicionesPrevias), nz(dto.condicionesPosteriores), nz(dto.prioridad),
        nz(dto.idDesarrollador), nz(dto.casoMantis), actor?.login || null,
      ],
    );
    const id = filas[0].id_cambio;
    await this.dataSource.query(
      `UPDATE gcd.cambio SET codigo = 'GC-' || LPAD($1::text, 4, '0') WHERE id_cambio = $1`,
      [id],
    );
    await this.dataSource.query(
      `INSERT INTO gcd.bitacora (id_cambio, persona_nombre, accion, estado_desde, estado_hasta)
       VALUES ($1,$2,'crear',NULL,'borrador')`,
      [id, actor?.login || null],
    );
    return this.obtenerCambio(id);
  }

  async actualizarCambio(id: number, dto: ActualizarCambioDto) {
    await this.obtenerCambio(id);
    const campos: string[] = [];
    const val: unknown[] = [];
    const set = (col: string, v: unknown, cast = '') => {
      if (v === undefined) return;
      val.push(v);
      campos.push(`${col} = $${val.length}${cast}`);
    };
    set('id_version', nz(dto.idVersion));
    set('id_modulo', nz(dto.idModulo));
    set('id_proceso', nz(dto.idProceso));
    set('tipo', nz(dto.tipo), '::gcd.tipo_cambio');
    set('titulo', dto.titulo?.trim());
    set('descripcion', dto.descripcion === undefined ? undefined : nz(dto.descripcion));
    set('objetivo', dto.objetivo === undefined ? undefined : nz(dto.objetivo));
    set('condiciones_previas', dto.condicionesPrevias === undefined ? undefined : nz(dto.condicionesPrevias));
    set('condiciones_posteriores', dto.condicionesPosteriores === undefined ? undefined : nz(dto.condicionesPosteriores));
    set('prioridad', nz(dto.prioridad), '::gcd.prioridad');
    set('id_desarrollador', nz(dto.idDesarrollador));
    set('caso_mantis', dto.casoMantis === undefined ? undefined : nz(dto.casoMantis));
    set('estado', nz(dto.estado), '::gcd.estado_cambio');
    if (!campos.length) return this.obtenerCambio(id);
    val.push(id);
    await this.dataSource.query(
      `UPDATE gcd.cambio SET ${campos.join(', ')}, updated_at = NOW() WHERE id_cambio = $${val.length}`,
      val,
    );
    return this.obtenerCambio(id);
  }

  async eliminarCambio(id: number) {
    await this.dataSource.query(`UPDATE gcd.cambio SET activo = FALSE, updated_at = NOW() WHERE id_cambio = $1`, [id]);
    return { ok: true };
  }

  /** Estado en vivo del caso Mantis vinculado (trazabilidad bidireccional). */
  async estadoMantis(id: number) {
    const cambio = await this.obtenerCambio(id);
    if (!cambio.caso_mantis) {
      return { configurado: this.mantis.configurado, vinculado: false };
    }
    const numero = parseInt(String(cambio.caso_mantis).replace(/[^0-9]/g, ''), 10);
    if (!numero || isNaN(numero)) {
      return { configurado: this.mantis.configurado, vinculado: false, error: 'El caso Mantis no es un número válido.' };
    }
    if (!this.mantis.configurado) {
      return { configurado: false, vinculado: true, error: 'Mantis no está configurado en el servidor.' };
    }
    try {
      const issue = await this.mantis.getIssue(numero);
      if (!issue) return { configurado: true, vinculado: true, error: `No se encontró la incidencia #${numero} en Mantis.` };
      const baseWeb = process.env.MANTIS_BASE_URL?.replace(/\/+$/, '') ?? '';
      return {
        configurado: true,
        vinculado: true,
        id: issue.id,
        summary: issue.summary,
        status: issue.status?.label ?? issue.status?.name ?? '',
        handler: issue.handler?.real_name ?? issue.handler?.name ?? '—',
        url: baseWeb ? `${baseWeb}/view.php?id=${issue.id}` : '',
      };
    } catch (e: any) {
      return { configurado: true, vinculado: true, error: e?.message ?? 'Error consultando Mantis' };
    }
  }

  /** Máquina de estados + registros de validación y bitácora. */
  async transicionar(id: number, dto: TransicionDto, actor?: UsuarioGestor) {
    const actual = await this.obtenerCambio(id);
    const regla = this.TRANSICIONES[dto.accion];
    if (!regla) throw new BadRequestException(`Acción desconocida: ${dto.accion}`);
    if (!regla.desde.includes(actual.estado)) {
      throw new BadRequestException(
        `No se puede ejecutar «${dto.accion}» desde el estado «${actual.estado}». Estados válidos: ${regla.desde.join(', ')}`,
      );
    }

    if (dto.accion === 'enviar_pruebas' && !actual.id_version) {
      throw new BadRequestException('Debe asignar el cambio a una versión antes de enviarlo a pruebas.');
    }

    const persona = await this.resolverPersona(actor);

    // Gate de documentación: requiere doc publicada (o la publica automáticamente).
    if (dto.accion === 'documentar') {
      const docs = await this.dataSource.query(
        `SELECT id_documentacion, estado FROM gcd.documentacion WHERE id_cambio = $1 ORDER BY id_documentacion DESC LIMIT 1`,
        [id],
      );
      if (!docs.length) {
        throw new BadRequestException('Debe redactar la documentación antes de marcarlo como documentado.');
      }
      if (docs[0].estado !== 'publicado') {
        await this.dataSource.query(
          `UPDATE gcd.documentacion SET estado = 'publicado', fecha_actualizacion = NOW() WHERE id_documentacion = $1`,
          [docs[0].id_documentacion],
        );
      }
    }
    if (dto.accion === 'publicar') {
      const docs = await this.dataSource.query(
        `SELECT id_documentacion, estado FROM gcd.documentacion WHERE id_cambio = $1 ORDER BY id_documentacion DESC LIMIT 1`,
        [id],
      );
      if (!docs.length || docs[0].estado !== 'publicado') {
        throw new BadRequestException('La documentación debe estar publicada antes de publicar el cambio.');
      }
    }

    await this.dataSource.transaction(async (tx) => {
      const extra = dto.accion === 'cerrar' ? ', fecha_cierre = NOW()' : '';
      await tx.query(
        `UPDATE gcd.cambio SET estado = $2::gcd.estado_cambio, updated_at = NOW()${extra} WHERE id_cambio = $1`,
        [id, regla.hasta],
      );
      await tx.query(
        `INSERT INTO gcd.bitacora (id_cambio, id_persona, persona_nombre, accion, estado_desde, estado_hasta, comentario)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, persona.id, persona.nombre, dto.accion, actual.estado, regla.hasta, nz(dto.comentario)],
      );
      if (regla.valida) {
        const resultado = dto.accion.startsWith('aprobar') ? 'aprobado' : 'rechazado';
        await tx.query(
          `INSERT INTO gcd.validacion (id_cambio, tipo, id_persona, persona_nombre, resultado, comentario)
           VALUES ($1,$2::gcd.tipo_validacion,$3,$4,$5::gcd.resultado_validacion,$6)`,
          [id, regla.valida, persona.id, persona.nombre, resultado, nz(dto.comentario)],
        );
      }
    });

    return this.obtenerCambio(id);
  }

  /* ==================== Documentación ==================== */

  async guardarDocumentacion(cambioId: number, dto: GuardarDocumentacionDto, actor?: UsuarioGestor) {
    await this.obtenerCambio(cambioId);
    const persona = await this.resolverPersona(actor);
    const existente = await this.dataSource.query(
      `SELECT id_documentacion, numero_version FROM gcd.documentacion WHERE id_cambio = $1 ORDER BY id_documentacion DESC LIMIT 1`,
      [cambioId],
    );
    if (existente.length) {
      const nuevoNumero = existente[0].numero_version + 1;
      const estado = dto.publicar ? 'publicado' : undefined;
      const setEstado = estado ? `, estado = '${estado}'::gcd.estado_documentacion` : '';
      await this.dataSource.query(
        `UPDATE gcd.documentacion
            SET titulo = $2, contenido = $3, numero_version = $4, id_autor = $5,
                autor_nombre = $6, fecha_actualizacion = NOW()${setEstado}
          WHERE id_documentacion = $1`,
        [existente[0].id_documentacion, nz(dto.titulo), nz(dto.contenido), nuevoNumero, persona.id, persona.nombre],
      );
    } else {
      await this.dataSource.query(
        `INSERT INTO gcd.documentacion (id_cambio, titulo, contenido, estado, numero_version, id_autor, autor_nombre)
         VALUES ($1,$2,$3, $4::gcd.estado_documentacion, 1, $5, $6)`,
        [cambioId, nz(dto.titulo), nz(dto.contenido), dto.publicar ? 'publicado' : 'borrador', persona.id, persona.nombre],
      );
    }
    return this.obtenerCambio(cambioId);
  }

  async publicarDocumentacion(cambioId: number) {
    await this.obtenerCambio(cambioId);
    await this.dataSource.query(
      `UPDATE gcd.documentacion SET estado = 'publicado', fecha_actualizacion = NOW()
        WHERE id_cambio = $1 AND id_documentacion = (
          SELECT id_documentacion FROM gcd.documentacion WHERE id_cambio = $1 ORDER BY id_documentacion DESC LIMIT 1)`,
      [cambioId],
    );
    return this.obtenerCambio(cambioId);
  }

  /** Base de conocimiento: cambios con documentación publicada (vista consultores). */
  async listarDocumentacion(f: QueryDocumentacionDto) {
    const cond: string[] = ['c.activo = TRUE', 'd.estado = \'publicado\''];
    const val: unknown[] = [];
    if (f.search?.trim()) {
      val.push(`%${f.search.trim()}%`);
      cond.push(`(c.titulo ILIKE $${val.length} OR d.titulo ILIKE $${val.length} OR d.contenido ILIKE $${val.length} OR c.codigo ILIKE $${val.length})`);
    }
    if (f.idModulo) {
      val.push(f.idModulo);
      cond.push(`c.id_modulo = $${val.length}`);
    }
    if (f.tipo) {
      val.push(f.tipo);
      cond.push(`c.tipo = $${val.length}::gcd.tipo_cambio`);
    }
    if (f.idVersion) {
      val.push(f.idVersion);
      cond.push(`c.id_version = $${val.length}`);
    }
    const limit = Math.min(Math.max(f.limit ?? 50, 1), 200);
    const page = Math.max(f.page ?? 1, 1);
    const offset = (page - 1) * limit;
    val.push(limit, offset);

    const filas = await this.dataSource.query(
      `SELECT c.id_cambio, c.codigo, c.tipo, c.titulo, c.estado, c.caso_mantis,
              c.objetivo, c.condiciones_previas, c.condiciones_posteriores,
              m.nombre AS modulo_nombre, pr.nombre AS proceso_nombre,
              v.numero AS version_numero,
              d.id_documentacion, d.titulo AS doc_titulo, d.contenido AS doc_contenido,
              d.numero_version AS doc_version, d.autor_nombre, d.fecha_actualizacion,
              COUNT(*) OVER () AS total
         FROM gcd.cambio c
         JOIN gcd.documentacion d ON d.id_cambio = c.id_cambio
            AND d.id_documentacion = (SELECT id_documentacion FROM gcd.documentacion WHERE id_cambio = c.id_cambio ORDER BY id_documentacion DESC LIMIT 1)
         LEFT JOIN gcd.modulo m ON m.id_modulo = c.id_modulo
         LEFT JOIN gcd.proceso pr ON pr.id_proceso = c.id_proceso
         LEFT JOIN gcd.version v ON v.id_version = c.id_version
        WHERE ${cond.join(' AND ')}
        ORDER BY d.fecha_actualizacion DESC
        LIMIT $${val.length - 1} OFFSET $${val.length}`,
      val,
    );
    const total = filas.length ? Number(filas[0].total) : 0;
    return {
      data: filas.map(({ total: _t, ...x }: any) => x),
      total,
      page,
      limit,
      totalPaginas: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /* ==================== Dashboard ==================== */

  async dashboard() {
    const resumen = await this.dataSource.query(
      `SELECT
         COUNT(*) FILTER (WHERE activo)::int AS total,
         COUNT(*) FILTER (WHERE activo AND estado = 'borrador')::int AS borradores,
         COUNT(*) FILTER (WHERE activo AND estado = 'en_desarrollo')::int AS en_desarrollo,
         COUNT(*) FILTER (WHERE activo AND estado = 'en_pruebas')::int AS en_pruebas,
         COUNT(*) FILTER (WHERE activo AND estado IN ('validado_tester','validado_gerencia'))::int AS validados,
         COUNT(*) FILTER (WHERE activo AND estado = 'documentado')::int AS documentados,
         COUNT(*) FILTER (WHERE activo AND estado IN ('publicado','cerrado'))::int AS publicados,
         COUNT(*) FILTER (WHERE activo AND estado <> 'cerrado')::int AS abiertos
       FROM gcd.cambio`,
    );
    const cerrados = await this.dataSource.query(
      `SELECT COUNT(*)::int AS total FROM gcd.cambio WHERE activo AND estado = 'cerrado'`,
    );
    const conDoc = await this.dataSource.query(
      `SELECT COUNT(*)::int AS total
         FROM gcd.cambio c
        WHERE c.activo AND c.estado = 'cerrado'
          AND EXISTS (SELECT 1 FROM gcd.documentacion d WHERE d.id_cambio = c.id_cambio AND d.estado = 'publicado')`,
    );
    const porEstado = await this.dataSource.query(
      `SELECT estado, COUNT(*)::int AS total FROM gcd.cambio WHERE activo GROUP BY estado ORDER BY total DESC`,
    );
    const porTipo = await this.dataSource.query(
      `SELECT tipo, COUNT(*)::int AS total FROM gcd.cambio WHERE activo GROUP BY tipo ORDER BY total DESC`,
    );
    const porModulo = await this.dataSource.query(
      `SELECT COALESCE(m.nombre,'Sin módulo') AS modulo, COUNT(*)::int AS total
         FROM gcd.cambio c LEFT JOIN gcd.modulo m ON m.id_modulo = c.id_modulo
        WHERE c.activo GROUP BY m.nombre ORDER BY total DESC`,
    );
    const porVersion = await this.dataSource.query(
      `SELECT COALESCE(v.numero,'Sin versión') AS version, COUNT(*)::int AS total
         FROM gcd.cambio c LEFT JOIN gcd.version v ON v.id_version = c.id_version
        WHERE c.activo GROUP BY v.numero ORDER BY v.numero DESC`,
    );
    const recientes = await this.dataSource.query(
      `SELECT c.id_cambio, c.codigo, c.titulo, c.estado, c.tipo, c.fecha_creacion
         FROM gcd.cambio c WHERE c.activo ORDER BY c.fecha_creacion DESC LIMIT 8`,
    );

    const totalCerrados = Number(cerrados[0]?.total ?? 0);
    const cerradosConDoc = Number(conDoc[0]?.total ?? 0);
    const pctDoc = totalCerrados ? Math.round((cerradosConDoc / totalCerrados) * 1000) / 10 : 100;

    return {
      resumen: resumen[0] ?? {},
      porEstado,
      porTipo,
      porModulo,
      porVersion,
      recientes,
      indicador: {
        cerrados: totalCerrados,
        cerradosConDoc,
        pctDoc,
        objetivo: 100,
      },
    };
  }
}
