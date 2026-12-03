import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  PermisoOptions,
  RequierePermiso,
} from '../../common/decorators/requiere-permiso.decorator';
import { SghEmailService } from './sgh-email.service';
import {
  ActualizarSghEmailDto,
  CrearSghEmailDto,
  QuerySghEmailDto,
} from './dto/sgh-email.dto';

const P = (
  permiso: PermisoOptions['permiso'] = 'seleccionar',
): PermisoOptions => ({ sistema: 'SGH', pagina: 'emails', permiso });

@ApiTags('SGH - Correos de copia')
@Controller('sgh/emails')
export class SghEmailController {
  constructor(private readonly emails: SghEmailService) {}

  @Get()
  @RequierePermiso(P())
  @ApiOperation({ summary: 'Listar correos de copia oculta' })
  listar(@Query() dto: QuerySghEmailDto) {
    return this.emails.listar(dto.filtro);
  }

  @Post()
  @RequierePermiso(P('insertar'))
  @ApiOperation({ summary: 'Crear correo de copia oculta' })
  crear(@Body() dto: CrearSghEmailDto) {
    return this.emails.crear(dto);
  }

  @Patch(':id')
  @RequierePermiso(P('actualizar'))
  @ApiOperation({ summary: 'Editar correo, flags o estado' })
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarSghEmailDto,
  ) {
    return this.emails.actualizar(id, dto);
  }

  @Delete(':id')
  @RequierePermiso(P('eliminar'))
  @ApiOperation({ summary: 'Desactivar correo (baja logica)' })
  eliminar(@Param('id', ParseIntPipe) id: number) {
    return this.emails.eliminar(id);
  }
}
