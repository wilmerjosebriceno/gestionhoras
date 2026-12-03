import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * Auto-reparación del esquema del módulo GCD (Gestión de Cambios y Documentación).
 *
 * Crea el esquema `gcd`, sus enums, tablas e índices; siembra los roles base y
 * registra el sistema en `public.sec_sistema` (módulo de Seguridad) si falta.
 * Es idempotente: se puede ejecutar en cada arranque sin efectos secundarios.
 */
@Injectable()
export class GcdSchemaService implements OnApplicationBootstrap {
  private readonly logger = new Logger(GcdSchemaService.name);

  constructor(private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.dataSource.query(DDL);
      await this.dataSource.query(SEED_SISTEMA);
      await this.dataSource.query(SEED_ROLES);
    } catch (e: any) {
      this.logger.error(
        `No se pudo verificar/crear el esquema gcd: ${e?.message ?? e}`,
      );
    }
  }
}

const DDL = `
CREATE SCHEMA IF NOT EXISTS gcd;

DO $$ BEGIN
  CREATE TYPE gcd.tipo_cambio AS ENUM ('nuevo','mejora','bugfix');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE gcd.estado_cambio AS ENUM ('borrador','en_desarrollo','en_pruebas','validado_tester','validado_gerencia','documentado','publicado','cerrado','rechazado');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE gcd.tipo_validacion AS ENUM ('tester','gerencia');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE gcd.resultado_validacion AS ENUM ('aprobado','rechazado');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE gcd.estado_documentacion AS ENUM ('borrador','publicado');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE gcd.estado_version AS ENUM ('planificada','en_desarrollo','en_pruebas','publicada');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE gcd.prioridad AS ENUM ('baja','media','alta');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Roles del módulo (catálogo)
CREATE TABLE IF NOT EXISTS gcd.rol (
  id_rol      SERIAL PRIMARY KEY,
  codigo      VARCHAR(40) NOT NULL UNIQUE,
  nombre      VARCHAR(100) NOT NULL,
  activo      BOOLEAN NOT NULL DEFAULT TRUE
);

-- Personas que participan (desarrolladores, testers, consultores, gerencia)
CREATE TABLE IF NOT EXISTS gcd.persona (
  id_persona   SERIAL PRIMARY KEY,
  id_usuario   UUID,
  nombre       VARCHAR(150) NOT NULL,
  correo       VARCHAR(150),
  cargo        VARCHAR(100),
  activo       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS gcd.persona_rol (
  id          SERIAL PRIMARY KEY,
  id_persona  INTEGER NOT NULL REFERENCES gcd.persona(id_persona) ON DELETE CASCADE,
  id_rol      INTEGER NOT NULL REFERENCES gcd.rol(id_rol) ON DELETE CASCADE,
  UNIQUE (id_persona, id_rol)
);

-- Módulos del ERP SIGESP (Finanzas, RRHH, Inventario, ...)
CREATE TABLE IF NOT EXISTS gcd.modulo (
  id_modulo    SERIAL PRIMARY KEY,
  codigo       VARCHAR(30) NOT NULL UNIQUE,
  nombre       VARCHAR(150) NOT NULL,
  descripcion  TEXT,
  activo       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Procesos dentro de un módulo
CREATE TABLE IF NOT EXISTS gcd.proceso (
  id_proceso   SERIAL PRIMARY KEY,
  id_modulo    INTEGER NOT NULL REFERENCES gcd.modulo(id_modulo) ON DELETE CASCADE,
  codigo       VARCHAR(30) NOT NULL,
  nombre       VARCHAR(200) NOT NULL,
  descripcion  TEXT,
  activo       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id_modulo, codigo)
);

-- Versiones / releases secuenciales (R2026.01, R2026.02, ...)
CREATE TABLE IF NOT EXISTS gcd.version (
  id_version         SERIAL PRIMARY KEY,
  numero             VARCHAR(20) NOT NULL UNIQUE,
  nombre             VARCHAR(200),
  descripcion        TEXT,
  fecha_planificada  DATE,
  fecha_publicacion  DATE,
  estado             gcd.estado_version NOT NULL DEFAULT 'planificada',
  creada_por         VARCHAR(50),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Cambio (release item): mejora, nuevo proceso o bugfix
CREATE TABLE IF NOT EXISTS gcd.cambio (
  id_cambio               SERIAL PRIMARY KEY,
  codigo                  VARCHAR(20) UNIQUE,
  id_version              INTEGER REFERENCES gcd.version(id_version),
  id_modulo               INTEGER REFERENCES gcd.modulo(id_modulo),
  id_proceso              INTEGER REFERENCES gcd.proceso(id_proceso),
  tipo                    gcd.tipo_cambio NOT NULL DEFAULT 'mejora',
  titulo                  VARCHAR(250) NOT NULL,
  descripcion             TEXT,
  objetivo                TEXT,
  condiciones_previas     TEXT,
  condiciones_posteriores TEXT,
  estado                  gcd.estado_cambio NOT NULL DEFAULT 'borrador',
  prioridad               gcd.prioridad NOT NULL DEFAULT 'media',
  id_desarrollador        INTEGER REFERENCES gcd.persona(id_persona),
  caso_mantis             VARCHAR(30),
  creado_por              VARCHAR(50),
  fecha_creacion          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fecha_cierre            TIMESTAMPTZ,
  activo                  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Validaciones (gates de tester y gerencia)
CREATE TABLE IF NOT EXISTS gcd.validacion (
  id_validacion  SERIAL PRIMARY KEY,
  id_cambio      INTEGER NOT NULL REFERENCES gcd.cambio(id_cambio) ON DELETE CASCADE,
  tipo           gcd.tipo_validacion NOT NULL,
  id_persona     INTEGER REFERENCES gcd.persona(id_persona),
  persona_nombre VARCHAR(150),
  resultado      gcd.resultado_validacion NOT NULL,
  comentario     TEXT,
  fecha          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Documentación (versionada por cambio)
CREATE TABLE IF NOT EXISTS gcd.documentacion (
  id_documentacion     SERIAL PRIMARY KEY,
  id_cambio            INTEGER NOT NULL REFERENCES gcd.cambio(id_cambio) ON DELETE CASCADE,
  titulo               VARCHAR(250),
  contenido            TEXT,
  estado               gcd.estado_documentacion NOT NULL DEFAULT 'borrador',
  numero_version       INTEGER NOT NULL DEFAULT 1,
  id_autor             INTEGER REFERENCES gcd.persona(id_persona),
  autor_nombre         VARCHAR(150),
  fecha_actualizacion  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bitácora (auditoría de transiciones)
CREATE TABLE IF NOT EXISTS gcd.bitacora (
  id_bitacora   SERIAL PRIMARY KEY,
  id_cambio     INTEGER NOT NULL REFERENCES gcd.cambio(id_cambio) ON DELETE CASCADE,
  id_persona    INTEGER REFERENCES gcd.persona(id_persona),
  persona_nombre VARCHAR(150),
  accion        VARCHAR(50) NOT NULL,
  estado_desde  gcd.estado_cambio,
  estado_hasta  gcd.estado_cambio,
  comentario    TEXT,
  fecha         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gcd_cambio_estado     ON gcd.cambio(estado);
CREATE INDEX IF NOT EXISTS idx_gcd_cambio_modulo     ON gcd.cambio(id_modulo);
CREATE INDEX IF NOT EXISTS idx_gcd_cambio_version    ON gcd.cambio(id_version);
CREATE INDEX IF NOT EXISTS idx_gcd_cambio_mantis     ON gcd.cambio(caso_mantis);
CREATE INDEX IF NOT EXISTS idx_gcd_proceso_modulo    ON gcd.proceso(id_modulo);
CREATE INDEX IF NOT EXISTS idx_gcd_validacion_cambio ON gcd.validacion(id_cambio);
CREATE INDEX IF NOT EXISTS idx_gcd_bitacora_cambio   ON gcd.bitacora(id_cambio);
`;

const SEED_SISTEMA = `
INSERT INTO public.sec_sistema (id_sistema, sistema, denominacion, descripcion, ruta, estatus)
SELECT 'a1b2c3d4-0000-4000-8000-000000000009'::uuid, 'GCD', 'Gestión de Cambios',
       'Registro, documentación y comunicación de cambios/mejoras/bugfixes del ERP SIGESP', '/gcd', 1
WHERE NOT EXISTS (SELECT 1 FROM public.sec_sistema WHERE sistema = 'GCD');
`;

const SEED_ROLES = `
INSERT INTO gcd.rol (codigo, nombre) VALUES
  ('DESARROLLADOR', 'Desarrollador'),
  ('TESTER', 'Tester'),
  ('CONSULTOR', 'Consultor'),
  ('RESPONSABLE_GERENCIA', 'Responsable de Gerencia')
ON CONFLICT (codigo) DO NOTHING;
`;
