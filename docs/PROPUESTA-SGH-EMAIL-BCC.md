# Propuesta: correos de copia oculta (BCC) para Cotizaciones y Soporte

> **Implementado el 2026-12-03.** Ver `SGH-EMAIL-BCC.md`.
> Cambios aprobados: esquema `sgh`, columnas `activo` y fechas, baja lógica,
> BCC en los tres flujos de Soporte y tarjeta de solo lectura en Cotizaciones.

**Fecha:** 2026-12-03
**Estado:** propuesta funcional y técnica (sin implementar)
**Módulo dueño:** Gestión de Horas (SGH)
**Consumidores:** Cotizaciones (COT) y Soporte (SOP)

---

## 1. Objetivo

Centralizar en **Gestión de Horas** una lista de correos internos que deben recibir
**copia oculta (BCC)** en dos flujos:

1. **Cotizaciones**: cada vez que se envía una cotización al cliente.
2. **Soporte**: cada vez que se envía al cliente una carta de cierre, una incidencia
   o un seguimiento.

La lista se administra una sola vez en SGH y se consume desde COT y SOP. En
Cotizaciones se muestra de forma **centrada y elegante**, en modo lectura, con
acceso directo a su administración.

**Objeto de negocio:** `SghEmail` (tabla `sgh_email`). Es un catálogo maestro de
SGH; no pertenece a Cotizaciones ni a Soporte.

---

## 2. Modelo de datos

### 2.1 Tabla

```sql
CREATE TABLE IF NOT EXISTS public.sgh_email (
  id_email         serial PRIMARY KEY,
  email            varchar(254) NOT NULL,
  envio_soporte    smallint NOT NULL DEFAULT 0,
  envio_cotizacion smallint NOT NULL DEFAULT 0,
  CONSTRAINT ck_sgh_email_soporte    CHECK (envio_soporte    IN (0, 1)),
  CONSTRAINT ck_sgh_email_cotizacion CHECK (envio_cotizacion IN (0, 1))
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_sgh_email_email
  ON public.sgh_email (lower(email));
```

| Columna | Tipo | Uso |
|---|---|---|
| `id_email` | serial | PK |
| `email` | varchar(254) | correo interno |
| `envio_soporte` | smallint 0/1 | recibe BCC en Soporte |
| `envio_cotizacion` | smallint 0/1 | recibe BCC en Cotizaciones |

**Decisiones:**

- Va en `public` con prefijo `sgh_`, igual que `sgh_client`, `sgh_dt_activity`, etc.
- Índice único sobre `lower(email)` para evitar duplicados por mayúsculas.
- Se guarda normalizado (`trim().toLowerCase()`).
- No se agregan `activo` ni fechas para mantenerla sencilla; si un correo deja de
  aplicar, se ponen ambos flags en `0` o se elimina.

### 2.2 Migración y creación automática

- Migración versionada: `backend/src/migrations/1980000000000-sgh-email.sql`.
- Servicio de esquema idempotente: `sgh-email-schema.service.ts`, ejecutado en
  `onApplicationBootstrap` (mismo patrón de `actividades-schema.service.ts` y
  `scrin-schema.service.ts`), para que la tabla exista en cualquier despliegue.

---

## 3. Backend

### 3.1 Estructura propuesta

```
backend/src/sgh/emails/
├── entities/sgh-email.entity.ts
├── dto/sgh-email.dto.ts
├── sgh-email.service.ts
├── sgh-email.controller.ts
├── sgh-email-schema.service.ts
└── sgh-email.module.ts
```

### 3.2 Entidad

```ts
@Entity({ name: 'sgh_email' })
export class SghEmail {
  @PrimaryGeneratedColumn({ name: 'id_email' })
  idEmail: number;

  @Column({ name: 'email', type: 'varchar', length: 254 })
  email: string;

  @Column({ name: 'envio_soporte', type: 'smallint', default: 0 })
  envioSoporte: number;

  @Column({ name: 'envio_cotizacion', type: 'smallint', default: 0 })
  envioCotizacion: number;
}
```

Registrar en `backend/src/config/database.config.ts`.

### 3.3 Módulo compartido

`SghEmailModule` registra la entidad y exporta `SghEmailService`. Se importa en:

- `SghEmailModule` (controller propio) → `app.module.ts`
- `CotizacionesModule` (para BCC)
- `SoporteModule` (para BCC)

No depende de `SghModule`, `CotizacionesModule` ni `SoporteModule`, así que no
genera ciclos (SGH ya importa Soporte).

### 3.4 Servicio

```ts
listar(filtro?: string): Promise<SghEmail[]>
crear(dto): Promise<SghEmail>
actualizar(id, dto): Promise<SghEmail>
eliminar(id): Promise<void>
bcc(flujo: 'soporte' | 'cotizacion'): Promise<string[]>
```

`bcc()`:

```sql
SELECT email
  FROM public.sgh_email
 WHERE envio_soporte = 1      -- o envio_cotizacion = 1
 ORDER BY email;
```

Reglas:

- Normaliza y valida con `@IsEmail()`.
- Si el correo ya existe (sin distinguir mayúsculas), responde `409`.
- `bcc()` deduplica y descarta cadenas vacías.
- Si la consulta falla, **no bloquea el envío**: registra un warning y devuelve
  `[]` (la copia es secundaria; el correo principal debe salir).

### 3.5 API

| Método | Ruta | Permiso | Función |
|---|---|---|---|
| GET | `/api/v1/sgh/emails?filtro=` | `SGH/emails` | listar |
| POST | `/api/v1/sgh/emails` | `SGH/emails:insertar` | crear |
| PATCH | `/api/v1/sgh/emails/:id` | `SGH/emails:actualizar` | editar flags/email |
| DELETE | `/api/v1/sgh/emails/:id` | `SGH/emails:eliminar` | eliminar |
| GET | `/api/v1/cotizaciones/emails-copia` | `COT/cotizaciones` | lectura para la tarjeta de COT |

`GET /cotizaciones/emails-copia` devuelve:

```json
{ "emails": ["calidad@sigesp.com.ve", "gerencia@sigesp.com.ve"] }
```

Así un consultor de Cotizaciones ve la lista **sin** permiso de SGH. La
administración sigue siendo exclusiva de SGH.

---

## 4. Integración con Cotizaciones

### 4.1 Punto exacto

`backend/src/cotizaciones/mail.service.ts` → `enviarCotizacion(...)`

Actualmente:

```ts
transport.sendMail({
  to: destinatario,
  subject,
  text,
  attachments: [...]
});
```

Cambio propuesto:

```ts
const bcc = await this.emails.bcc('cotizacion');

transport.sendMail({
  to: destinatario,
  bcc: bcc.filter((e) => e !== destinatario),
  ...
});
```

- Se inyecta `SghEmailService` en `MailService`.
- No hay que tocar el controlador `POST /cotizaciones/:id/enviar`.
- Si no hay correos con `envio_cotizacion = 1`, `bcc` se omite.
- El histórico (`registrarHistorial`) agrega `Copia oculta: N correo(s)`.
- La respuesta puede incluir `bcc: number` para que la UI lo muestre.

### 4.2 Resultado

Cada envío de cotización llega al cliente y, oculto, a los correos configurados.
El cliente **no ve** esas direcciones.

---

## 5. Integración con Soporte

### 5.1 Punto exacto

`backend/src/soporte/soporte-mail.service.ts` → `enviar(correo)`

Es el embudo único de las tres salidas al cliente:

| Flujo | Método |
|---|---|
| Carta de cierre | `SoporteService.enviarCartaCierre` |
| Incidencia con adjuntos | `SoporteService.enviarIncidenciaCorreo` |
| Seguimiento | `SoporteService.enviarSeguimientoCliente` |

Cambio propuesto:

```ts
const bcc = await this.emails.bcc('soporte');

this.transporte.sendMail({
  to: correo.para,
  cc: correo.cc,
  bcc: bcc.filter((e) => e !== correo.para && e !== correo.cc),
  ...
});
```

- Se inyecta `SghEmailService` en `SoporteMailService`.
- Aplica a **todas** las salidas al cliente, sin repetir lógica en cada método.
- El historial del ticket registra `Copia oculta: N`.
- Si SMTP no está configurado, se mantiene el comportamiento actual (simulado).

> Alternativa: aplicar BCC solo a la “respuesta al cliente” y no a la carta de
> cierre. La propuesta recomienda **todas** las salidas, que es lo que el usuario
> espera al marcar `envio_soporte = 1`.

---

## 6. Frontend

### 6.1 Maestro en Gestión de Horas

**Ruta:** `/sgh/emails`
**Menú:** SGH → Catálogos → **Correos de copia**
**Permiso:** `SGH/emails`

Diseño:

- Contenedor centrado `max-w-4xl mx-auto`.
- Tarjeta blanca, borde suave, sombra ligera.
- Formulario arriba: email + dos toggles (`Soporte`, `Cotizaciones`) + botón Agregar.
- Tabla limpia: correo, Soporte (chip), Cotizaciones (chip), acciones.
- Chips verdes para activo y grises para inactivo.
- Validación en línea y confirmación al eliminar.
- Contador: “3 correos · 2 reciben cotizaciones”.

Mockup:

```
┌──────────────────────────────────────────────────────────┐
│  Correos de copia oculta                                 │
│  Se envían en BCC; el cliente no los ve.                 │
│                                                          │
│  [ correo@sigesp.com.ve            ] [Soporte ✓] [Cot ✓] │
│                                         [ Agregar ]      │
│                                                          │
│  correo                    Soporte   Cotizaciones        │
│  calidad@sigesp.com.ve       ●          ●        Editar  │
│  gerencia@sigesp.com.ve      ○          ●        Editar  │
└──────────────────────────────────────────────────────────┘
```

### 6.2 Tarjeta en Cotizaciones

**Ubicación:** `cotizaciones-list.component.html`, arriba de la tabla, centrada.

```
┌──────────────────────────────────────────────────┐
│        Copias ocultas de cotizaciones            │
│                                                  │
│  [calidad@sigesp.com.ve] [gerencia@sigesp...]    │
│                                                  │
│  Se enviarán en copia oculta (BCC) en cada       │
│  cotización.                                     │
│                                                  │
│  Administrar en Gestión de Horas →               │
└──────────────────────────────────────────────────┘
```

- `max-w-3xl mx-auto`, centrada, con chips y texto pequeño.
- Solo lectura: consume `GET /cotizaciones/emails-copia`.
- El enlace “Administrar” se muestra solo si el usuario es admin o tiene
  `SGH/emails`.
- Si no hay correos: “No hay copias ocultas configuradas.”
- En el diálogo de envío se agrega: “Se enviará a cliente@ y copia oculta a N
  correo(s).”

### 6.3 Pista en Soporte (opcional)

En los diálogos de carta de cierre / incidencia / seguimiento, una línea:

> “Se enviará copia oculta a N correo(s) de Soporte.”

Se puede obtener del mismo servicio o incluir `bccCount` en la respuesta de
previsualización.

---

## 7. Permisos, menú y ayuda

| Elemento | Cambio |
|---|---|
| `backend/permisos/xml/sec_arbol_sgh.xml` | página `emails` |
| `frontend/src/app/core/config/permisos.map.ts` | `/sgh/emails` → `SGH/emails` |
| `frontend/src/app/core/config/menu.config.ts` | ítem “Correos de copia” |
| `frontend/src/app/sgh/sgh.module.ts` | ruta y declaración |
| `backend/ayuda/ayuda.json` | `SGH/emails` |
| `frontend/src/app/sgh/emails/` | componente |

El administrador ve todo; los consultores de COT solo ven la tarjeta de lectura.

---

## 8. Reglas de comportamiento

1. `envio_cotizacion = 1` → BCC en **cada** envío de cotización.
2. `envio_soporte = 1` → BCC en **cada** correo al cliente desde Soporte.
3. Ambos flags pueden estar activos a la vez.
4. Si ambos están en `0`, el correo no recibe nada.
5. El correo se normaliza a minúsculas y se valida con formato RFC básico.
6. No se permiten duplicados (índice único).
7. Se excluye de BCC cualquier dirección que ya esté en `to` o `cc`.
8. No se registran las direcciones en logs; solo el conteo.
9. Si falla la lectura de la tabla, el correo principal se envía sin BCC y se
   registra un warning.
10. Si el envío falla, se mantiene el comportamiento actual (error al usuario).

---

## 9. Pruebas

| Caso | Resultado esperado |
|---|---|
| Crear correo con `envio_cotizacion=1` | aparece en la tarjeta de COT |
| Enviar cotización | el mensaje lleva `bcc` con ese correo |
| Correo con `envio_cotizacion=0` | no aparece en `bcc` de cotización |
| `envio_soporte=1` + carta de cierre | `bcc` presente |
| `envio_soporte=1` + incidencia | `bcc` presente |
| `envio_soporte=1` + seguimiento | `bcc` presente |
| Ambos flags en 0 | sin `bcc` |
| Email duplicado con mayúsculas | `409` |
| Email inválido | `400` |
| Sin registros | envío normal, sin BCC |
| Cliente también está en BCC | se deduplica, no recibe dos veces |
| Usuario COT sin permiso SGH | ve la tarjeta, no puede administrar |

Para pruebas de correo real se recomienda Mailtrap/Ethereal y revisar el campo
`bcc` del mensaje, sin enviar a clientes reales.

---

## 10. Plan de implementación

| Fase | Alcance | Esfuerzo |
|---|---|---|
| 1 | DDL + entidad + módulo + API + pruebas | 0,5–1 día |
| 2 | Pantalla SGH (maestro) + permisos/menú/ayuda | 1 día |
| 3 | BCC en Cotizaciones + tarjeta centrada | 0,5 día |
| 4 | BCC en Soporte + pista en diálogos | 0,5 día |
| 5 | QA, correos de prueba y documentación | 0,5 día |

**Total:** 2–3 días.

---

## 11. Archivos que se tocarían

```
backend/
├── src/migrations/1980000000000-sgh-email.sql              nuevo
├── src/sgh/emails/                                         nuevo
│   ├── entities/sgh-email.entity.ts
│   ├── dto/sgh-email.dto.ts
│   ├── sgh-email.service.ts
│   ├── sgh-email.controller.ts
│   ├── sgh-email-schema.service.ts
│   └── sgh-email.module.ts
├── src/config/database.config.ts                           + SghEmail
├── src/app.module.ts                                       + SghEmailModule
├── src/cotizaciones/cotizaciones.module.ts                 + import
├── src/cotizaciones/mail.service.ts                        + bcc
├── src/cotizaciones/cotizaciones.controller.ts             + emails-copia
├── src/soporte/soporte.module.ts                           + import
├── src/soporte/soporte-mail.service.ts                     + bcc
├── permisos/xml/sec_arbol_sgh.xml                          + emails
└── ayuda/ayuda.json                                        + SGH/emails

frontend/
├── src/app/sgh/emails/emails.component.ts|html             nuevo
├── src/app/sgh/sgh.module.ts                               ruta
├── src/app/core/config/menu.config.ts                      ítem
├── src/app/core/config/permisos.map.ts                     ruta
└── src/app/cotizaciones/cotizaciones-list/…                tarjeta
```

---

## 12. Decisiones que necesito confirmar

1. **Ubicación:** `public.sgh_email` (recomendado, consistente con SGH) o un
   esquema `sgh`.
2. **Borrado:** eliminar el registro (recomendado para una tabla sencilla) o
   agregar `activo`/fechas de auditoría.
3. **Alcance en Soporte:** BCC en las tres salidas (carta, incidencia,
   seguimiento; recomendado) o solo en la respuesta al cliente.
4. **Edición desde Cotizaciones:** solo lectura + enlace a SGH (recomendado) o
   permitir editar también desde COT.
5. **Validación:** exigir al menos un flag activo al crear un correo, o permitir
   correos “apagados” (recomendado permitir).

Con esas respuestas puedo implementarlo por fases y dejar pruebas y documentación.
