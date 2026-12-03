import { Module } from '@nestjs/common';
import { GiiController } from './gii.controller';
import { GiiAdminController } from './gii-admin.controller';
import { GiiMetricasController } from './gii-metricas.controller';
import { GiiService } from './gii.service';
import { GiiAdminService } from './gii-admin.service';
import { GiiMetricasService } from './gii-metricas.service';
import { GiiSchemaService } from './gii-schema.service';

/**
 * Modulo GII - Gestion de Impacto Integrado.
 *
 * Responde que modulos deben probarse ante un cambio en SIGESP ERP v3 o en
 * gestionsigesp. Independiente de SGH y Soporte: su esquema (`gii`) vive en la
 * base del proyecto y se asegura al arrancar mediante GiiSchemaService.
 */
@Module({
  controllers: [GiiController, GiiAdminController, GiiMetricasController],
  providers: [
    GiiService,
    GiiAdminService,
    GiiMetricasService,
    GiiSchemaService,
  ],
})
export class GiiModule {}
