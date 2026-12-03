import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Correo interno que recibe copia oculta (BCC) en Cotizaciones y/o Soporte.
 * Catalogo maestro del modulo SGH.
 */
@Entity({ name: 'email', schema: 'sgh' })
export class SghEmail {
  @PrimaryGeneratedColumn({ name: 'id_email' })
  idEmail: number;

  @Column({ name: 'email', type: 'varchar', length: 254 })
  email: string;

  @Column({ name: 'celular', type: 'varchar', length: 50, nullable: true })
  celular?: string | null;

  @Column({ name: 'envio_soporte', type: 'smallint', default: 0 })
  envioSoporte: number;

  @Column({ name: 'envio_cotizacion', type: 'smallint', default: 0 })
  envioCotizacion: number;

  @Column({ name: 'activo', type: 'smallint', default: 1 })
  activo: number;

  @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' })
  creadoEn: Date;

  @UpdateDateColumn({ name: 'actualizado_en', type: 'timestamptz' })
  actualizadoEn: Date;
}
