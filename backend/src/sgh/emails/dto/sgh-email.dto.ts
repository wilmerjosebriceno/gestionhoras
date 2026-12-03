import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

/** Filtro del catalogo. */
export class QuerySghEmailDto {
  @IsOptional()
  @IsString()
  filtro?: string;
}

/** Alta de un correo de copia. */
export class CrearSghEmailDto {
  @IsEmail({}, { message: 'email invalido' })
  @MaxLength(254)
  email: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  celular?: string;

  @IsOptional()
  @IsIn([0, 1], { message: 'envio_soporte debe ser 0 o 1' })
  envio_soporte?: number;

  @IsOptional()
  @IsIn([0, 1], { message: 'envio_cotizacion debe ser 0 o 1' })
  envio_cotizacion?: number;
}

/** Edicion de un correo de copia. */
export class ActualizarSghEmailDto {
  @IsOptional()
  @IsEmail({}, { message: 'email invalido' })
  @MaxLength(254)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  celular?: string;

  @IsOptional()
  @IsIn([0, 1], { message: 'envio_soporte debe ser 0 o 1' })
  envio_soporte?: number;

  @IsOptional()
  @IsIn([0, 1], { message: 'envio_cotizacion debe ser 0 o 1' })
  envio_cotizacion?: number;

  @IsOptional()
  @IsIn([0, 1], { message: 'activo debe ser 0 o 1' })
  activo?: number;
}
