import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * Crea/verifica el esquema `sgh` y la tabla `sgh.email`.
 * Idempotente: se ejecuta en cada arranque.
 */
@Injectable()
export class SghEmailSchemaService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SghEmailSchemaService.name);

  constructor(private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.dataSource.query(DDL);
      this.logger.log('Esquema sgh.email verificado');
    } catch (e: any) {
      this.logger.error(
        `No se pudo verificar/crear sgh.email: ${e?.message ?? e}`,
      );
    }
  }
}

const DDL = `
CREATE SCHEMA IF NOT EXISTS sgh;

CREATE TABLE IF NOT EXISTS sgh.email (
  id_email         serial PRIMARY KEY,
  email            varchar(254) NOT NULL,
  celular          varchar(50),
  envio_soporte    smallint NOT NULL DEFAULT 0,
  envio_cotizacion smallint NOT NULL DEFAULT 0,
  activo           smallint NOT NULL DEFAULT 1,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  actualizado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_sgh_email_soporte    CHECK (envio_soporte    IN (0, 1)),
  CONSTRAINT ck_sgh_email_cotizacion CHECK (envio_cotizacion IN (0, 1)),
  CONSTRAINT ck_sgh_email_activo     CHECK (activo           IN (0, 1))
);

ALTER TABLE sgh.email ADD COLUMN IF NOT EXISTS celular varchar(50);
ALTER TABLE sgh.email ADD COLUMN IF NOT EXISTS activo smallint NOT NULL DEFAULT 1;
ALTER TABLE sgh.email ADD COLUMN IF NOT EXISTS creado_en timestamptz NOT NULL DEFAULT now();
ALTER TABLE sgh.email ADD COLUMN IF NOT EXISTS actualizado_en timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  ALTER TABLE sgh.email ADD CONSTRAINT ck_sgh_email_soporte
    CHECK (envio_soporte IN (0, 1));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE sgh.email ADD CONSTRAINT ck_sgh_email_cotizacion
    CHECK (envio_cotizacion IN (0, 1));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE sgh.email ADD CONSTRAINT ck_sgh_email_activo
    CHECK (activo IN (0, 1));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS ux_sgh_email_email
  ON sgh.email (lower(email));
`;
