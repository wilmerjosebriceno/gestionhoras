import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GII_DDL } from './gii-ddl';

/**
 * Auto-reparacion del esquema del modulo GII (Gestion de Impacto Integrado).
 *
 * Crea el esquema `gii`, sus tablas, indices, funciones y vistas; siembra las
 * reglas y los objetivos; y registra el sistema en `public.sec_sistema`.
 *
 * Replica src/migrations/1970000000000-gii-schema.sql (idempotente).
 * Se ejecuta en cada arranque, igual que GpiSchemaService y GcdSchemaService.
 */
@Injectable()
export class GiiSchemaService implements OnApplicationBootstrap {
  private readonly logger = new Logger(GiiSchemaService.name);

  constructor(private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.dataSource.query(GII_DDL);
      this.logger.log('Esquema gii verificado');
    } catch (e: any) {
      this.logger.error(
        `No se pudo verificar/crear el esquema gii: ${e?.message ?? e}`,
      );
    }
  }
}
