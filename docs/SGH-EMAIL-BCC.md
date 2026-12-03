# SGH — Correos de copia oculta (BCC) · implementación

**Fecha:** 2026-12-03
**Estado:** implementado y probado
**Módulo dueño:** SGH
**Consumidores:** Cotizaciones y Soporte

---

## 1. Modelo final

Tabla **`sgh.email`** (esquema `sgh`).

```sql
CREATE SCHEMA IF NOT EXISTS sgh;

CREATE TABLE sgh.email (
  id_email         serial PRIMARY KEY,
  email            varchar(254) NOT NULL,
  envio_soporte    smallint NOT NULL DEFAULT 0,
  envio_cotizacion smallint NOT NULL DEFAULT 0,
  activo           smallint NOT NULL DEFAULT 1,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  actualizado_en   timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX ux_sgh_email_email ON sgh.email (lower(email));
```

Decisiones aplicadas:

| Decisión | Resultado |
|---|---|
| Ubicación | esquema `sgh` |
| Auditoría | `activo`, `creado_en`, `actualizado_en` |
| Baja | lógica (`activo = 0`), conserva historial |
| Flags | ambos pueden estar en `0` |
| Mayúsculas | correo normalizado y único por `lower(email)` |

Migración: `backend/src/migrations/1980000000000-sgh-email.sql`.
Además, `SghEmailSchemaService` crea/verifica el esquema al arrancar.

---

## 2. API

| Método | Ruta | Permiso | Función |
|---|---|---|---|
| GET | `/api/v1/sgh/emails` | `SGH/emails` | listar |
| POST | `/api/v1/sgh/emails` | `SGH/emails:insertar` | crear |
| PATCH | `/api/v1/sgh/emails/:id` | `SGH/emails:actualizar` | editar correo/flags/estado |
| DELETE | `/api/v1/sgh/emails/:id` | `SGH/emails:eliminar` | baja lógica |
| GET | `/api/v1/cotizaciones/emails-copia` | `COT/cotizaciones` | solo lectura para la tarjeta de COT |

`GET /cotizaciones/emails-copia` devuelve:

```json
{ "emails": ["calidad@sigesp.com.ve"] }
```

---

## 3. Integración

### Cotizaciones

`backend/src/cotizaciones/mail.service.ts`

- Inyecta `SghEmailService`.
- `bcc('cotizacion')` devuelve los correos activos con `envio_cotizacion = 1`.
- Se agrega `bcc` al `sendMail`, excluyendo al destinatario principal.
- La respuesta del envío incluye `bcc` (cantidad) y el historial registra
  “copia oculta a N correo(s)”.

### Soporte

`backend/src/soporte/soporte-mail.service.ts`

- Inyecta `SghEmailService`.
- `bcc('soporte')` devuelve los correos activos con `envio_soporte = 1`.
- Se agrega `bcc` al `sendMail`, excluyendo `para` y `cc`.
- Cubre los tres flujos:
  - `enviarCartaCierre`
  - `enviarIncidenciaCorreo`
  - `enviarSeguimientoCliente`
- Los historiales registran `(BCC: N)`.
- Si la lectura del catálogo falla, el correo principal se envía sin BCC y se
  registra un warning.

---

## 4. Interfaz

### Maestro en SGH

Ruta `/sgh/emails` · menú **SGH → Catálogos → Correos de copia**.

- Tarjeta centrada `max-w-4xl`.
- Formulario: correo + toggles Cotizaciones/Soporte + activo.
- Tabla con indicadores, editar, desactivar y reactivar.
- Contadores de activos y de cada flujo.

### Tarjeta en Cotizaciones

- Centrada `max-w-3xl`, arriba de la lista.
- Muestra los correos activos con `envio_cotizacion = 1` como chips.
- Texto: “Se envían en copia oculta (BCC); el cliente no ve estas direcciones.”
- Enlace **Administrar en Gestión de Horas** solo para admin o usuarios con
  `SGH/emails`.
- Si no hay correos, muestra “No hay correos configurados para cotizaciones.”

### Soporte

No se agregó pantalla nueva. El BCC se aplica en el servicio de correo; las
respuestas incluyen `bcc` con la cantidad.

---

## 5. Verificación realizada

| Prueba | Resultado |
|---|---|
| Tabla `sgh.email` | creada con 7 columnas e índice único |
| Crear correo solo cotización | OK |
| Crear correo con ambos flags | OK |
| Correo duplicado con mayúsculas | **409** |
| Correo inválido | **400** |
| Ambos flags en 0 | permitido |
| `bcc('cotizacion')` | devuelve solo los activos con flag 1 |
| `bcc('soporte')` | devuelve solo los activos con flag 1 |
| Desactivar | desaparece de `emails-copia` |
| Tarjeta de Cotizaciones | chips correctos y enlace de administración |
| Maestro SGH | listado, creación y contadores sin errores |
| Consola del navegador | sin errores |

---

## 6. Despliegue

```bash
psql -h localhost -U postgres -d db_gestionhoras_sigesp \
  -v ON_ERROR_STOP=1 \
  -f backend/src/migrations/1980000000000-sgh-email.sql
```

O simplemente reiniciar el backend: `SghEmailSchemaService` crea el esquema y la
tabla de forma idempotente.

Después:

1. Recompilar backend y frontend.
2. Asignar `SGH/emails` a los usuarios que deban administrar el catálogo.
3. Verificar que los correos tengan los flags correctos.

---

## 7. Archivos

```
backend/
├── src/migrations/1980000000000-sgh-email.sql
├── src/sgh/emails/
│   ├── entities/sgh-email.entity.ts
│   ├── dto/sgh-email.dto.ts
│   ├── sgh-email.service.ts
│   ├── sgh-email.controller.ts
│   ├── sgh-email-schema.service.ts
│   └── sgh-email.module.ts
├── src/config/database.config.ts
├── src/sgh/sgh.module.ts
├── src/cotizaciones/cotizaciones.module.ts
├── src/cotizaciones/mail.service.ts
├── src/cotizaciones/cotizaciones.controller.ts
├── src/soporte/soporte.module.ts
├── src/soporte/soporte-mail.service.ts
├── src/soporte/soporte.service.ts
├── permisos/xml/sec_arbol_sgh.xml
└── ayuda/ayuda.json

frontend/
├── src/app/sgh/emails/emails.component.ts|html
├── src/app/sgh/emails/emails.component.service.ts
├── src/app/sgh/sgh.module.ts
├── src/app/core/config/menu.config.ts
├── src/app/core/config/permisos.map.ts
├── src/app/cotizaciones/cotizaciones-list/…
└── src/app/cotizaciones/services/cotizaciones.service.ts
```

---

## 8. Nota de entorno

Durante la verificación local, `backend/.env` apuntaba a `DB_PORT=5432` y a otra
contraseña, mientras el PostgreSQL de desarrollo escucha en **5434**. El backend
se probó con variables de entorno temporales, sin modificar el `.env`.

Antes de reiniciar en local, confirme los valores correctos de `DB_PORT` y
`DB_PASSWORD` en `backend/.env`.
