import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Raw, Repository } from 'typeorm';
import { SghEmail } from './entities/sgh-email.entity';
import { ActualizarSghEmailDto, CrearSghEmailDto } from './dto/sgh-email.dto';

export interface SghEmailContacto {
  email: string;
  celular: string | null;
}

@Injectable()
export class SghEmailService {
  constructor(
    @InjectRepository(SghEmail)
    private readonly repo: Repository<SghEmail>,
  ) {}

  private normalizar(email: string): string {
    return String(email || '').trim().toLowerCase();
  }

  private normalizarCelular(valor?: string): string | null {
    const celular = String(valor ?? '').trim();
    return celular || null;
  }

  private async existe(email: string, excluirId?: number): Promise<boolean> {
    const fila = await this.repo.findOne({
      where: {
        email: Raw((alias) => `lower(${alias}) = :email`, { email }),
      },
    });
    return !!fila && fila.idEmail !== excluirId;
  }

  /** Lista completa (activos primero). */
  async listar(filtro?: string): Promise<SghEmail[]> {
    const texto = (filtro ?? '').trim();
    const where = texto
      ? { email: Raw((alias) => `${alias} ILIKE :texto`, { texto: `%${texto}%` }) }
      : {};
    return this.repo.find({
      where,
      order: { activo: 'DESC', email: 'ASC' },
    });
  }

  async crear(dto: CrearSghEmailDto): Promise<SghEmail> {
    const email = this.normalizar(dto.email);
    const celular = this.normalizarCelular(dto.celular);
    const envioCotizacion = dto.envio_cotizacion ?? 0;

    if (envioCotizacion === 1 && !celular) {
      throw new BadRequestException(
        'Si el correo recibe cotizaciones, indique un celular para que aparezca en el PDF',
      );
    }
    if (await this.existe(email)) {
      throw new ConflictException(`El correo ${email} ya existe`);
    }

    const fila = this.repo.create({
      email,
      celular,
      envioSoporte: dto.envio_soporte ?? 0,
      envioCotizacion,
      activo: 1,
    });

    try {
      return await this.repo.save(fila);
    } catch (e: any) {
      if (e?.code === '23505') {
        throw new ConflictException(`El correo ${email} ya existe`);
      }
      throw e;
    }
  }

  async actualizar(
    id: number,
    dto: ActualizarSghEmailDto,
  ): Promise<SghEmail> {
    const fila = await this.repo.findOne({ where: { idEmail: id } });
    if (!fila) {
      throw new NotFoundException(`Correo ${id} no encontrado`);
    }

    if (dto.email !== undefined) {
      const email = this.normalizar(dto.email);
      if (await this.existe(email, id)) {
        throw new ConflictException(`El correo ${email} ya existe`);
      }
      fila.email = email;
    }
    const celular =
      dto.celular !== undefined
        ? this.normalizarCelular(dto.celular)
        : fila.celular;
    const envioCotizacion =
      dto.envio_cotizacion !== undefined
        ? dto.envio_cotizacion
        : fila.envioCotizacion;

    if (envioCotizacion === 1 && !celular) {
      throw new BadRequestException(
        'Si el correo recibe cotizaciones, indique un celular para que aparezca en el PDF',
      );
    }

    if (dto.celular !== undefined) fila.celular = celular;
    if (dto.envio_soporte !== undefined) fila.envioSoporte = dto.envio_soporte;
    if (dto.envio_cotizacion !== undefined) {
      fila.envioCotizacion = envioCotizacion;
    }
    if (dto.activo !== undefined) fila.activo = dto.activo;

    return this.repo.save(fila);
  }

  /** Baja logica: conserva el registro y su historial. */
  async eliminar(id: number): Promise<SghEmail> {
    const fila = await this.repo.findOne({ where: { idEmail: id } });
    if (!fila) {
      throw new NotFoundException(`Correo ${id} no encontrado`);
    }
    fila.activo = 0;
    return this.repo.save(fila);
  }

  /**
   * Correos que deben recibir copia oculta para un flujo.
   * Solo activos y con el flag del flujo en 1.
   */
  async bcc(flujo: 'soporte' | 'cotizacion'): Promise<string[]> {
    if (flujo !== 'soporte' && flujo !== 'cotizacion') {
      throw new BadRequestException(`Flujo invalido: ${flujo}`);
    }

    const filas = await this.repo.find({
      where:
        flujo === 'soporte'
          ? { activo: 1, envioSoporte: 1 }
          : { activo: 1, envioCotizacion: 1 },
      order: { email: 'ASC' },
    });

    const vistos = new Set<string>();
    const salida: string[] = [];
    for (const f of filas) {
      const email = this.normalizar(f.email);
      if (!email || vistos.has(email)) continue;
      vistos.add(email);
      salida.push(email);
    }
    return salida;
  }

  /**
   * Contactos activos que reciben copia en cotizaciones.
   * Devuelve correo y celular para la tarjeta de Cotizaciones y el PDF.
   */
  async contactosCotizacion(): Promise<SghEmailContacto[]> {
    const filas = await this.repo.find({
      where: { activo: 1, envioCotizacion: 1 },
      order: { email: 'ASC' },
    });

    const vistos = new Set<string>();
    const salida: SghEmailContacto[] = [];
    for (const f of filas) {
      const email = this.normalizar(f.email);
      if (!email || vistos.has(email)) continue;
      vistos.add(email);
      salida.push({
        email,
        celular: String(f.celular || '').trim() || null,
      });
    }
    return salida;
  }

  /** Teléfonos únicos de los contactos de cotización (para el PDF). */
  async telefonosCotizacion(): Promise<string[]> {
    const contactos = await this.contactosCotizacion();
    const vistos = new Set<string>();
    const salida: string[] = [];
    for (const c of contactos) {
      if (!c.celular || vistos.has(c.celular)) continue;
      vistos.add(c.celular);
      salida.push(c.celular);
    }
    return salida;
  }
}
