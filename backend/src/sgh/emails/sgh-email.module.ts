import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SghEmail } from './entities/sgh-email.entity';
import { SghEmailService } from './sgh-email.service';
import { SghEmailController } from './sgh-email.controller';
import { SghEmailSchemaService } from './sgh-email-schema.service';

/**
 * Catalogo de correos de copia oculta (BCC) de SGH.
 * Lo consumen Cotizaciones y Soporte; no depende de esos modulos.
 */
@Module({
  imports: [TypeOrmModule.forFeature([SghEmail])],
  controllers: [SghEmailController],
  providers: [SghEmailService, SghEmailSchemaService],
  exports: [SghEmailService],
})
export class SghEmailModule {}
