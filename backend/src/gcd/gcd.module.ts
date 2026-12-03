import { Module } from '@nestjs/common';
import { MantisModule } from '../mantis/mantis.module';
import { GcdController } from './gcd.controller';
import { GcdService } from './gcd.service';
import { GcdSchemaService } from './gcd-schema.service';

/**
 * Módulo GCD - Gestión de Cambios y Documentación.
 *
 * Controla el registro, validación, documentación y comunicación de los
 * cambios/mejoras/bugfixes del ERP SIGESP, con trazabilidad a MantisBT.
 * Su esquema (`gcd`) se asegura al arrancar mediante GcdSchemaService.
 */
@Module({
  imports: [MantisModule],
  controllers: [GcdController],
  providers: [GcdService, GcdSchemaService],
})
export class GcdModule {}
