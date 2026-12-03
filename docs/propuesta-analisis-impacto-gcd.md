# Análisis de impacto obligatorio en GCD

Documento de evaluación y propuesta. **Estado: PROPUESTA (sin implementar).**

Sistema **SIGESP** · Backend NestJS + PostgreSQL (`gcd`) · Frontend Angular · Integración MantisBT.

---

## 1. Problema

En la atención de incidencias del ERP SIGESP, los consultores evalúan y prueban el proceso
reportado, pero en un porcentaje alto **no realizan la integración completa**: no identifican
todos los módulos que pueden verse afectados por un cambio.

Consecuencias:

- Regresiones detectadas por el cliente después de publicar.
- Pruebas desiguales según la experiencia del consultor.
- Conocimiento de dependencias que vive solo en la cabeza de los consultores senior.
- Gerencia aprueba sin evidencia de que se evaluó el impacto completo.

GCD hoy documenta **qué cambió** y **quién lo validó**, pero no obliga a responder:
**¿qué más se puede romper con esto?**

---

## 2. Principio rector

> Un cambio no se cierra hasta que su **matriz de impacto** está declarada,
> probada y sin pendientes.

El impacto deja de ser una buena práctica tácita y pasa a ser un **dato obligatorio del flujo**.

---

## 3. Modelo de datos

### 3.1 Enumeraciones

```sql
DO $$ BEGIN
  CREATE TYPE gcd.tipo_impacto AS ENUM ('directo','indirecto','sin_impacto');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE gcd.estado_impacto AS ENUM ('pendiente','probado','no_aplica');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE gcd.fuerza_dependencia AS ENUM ('alta','media','baja');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
```

### 3.2 Matriz de impacto (`gcd.impacto`)

Una fila por cada módulo/proceso que el cambio puede afectar.

```sql
CREATE TABLE IF NOT EXISTS gcd.impacto (
  id_impacto        SERIAL PRIMARY KEY,
  id_cambio         INTEGER NOT NULL REFERENCES gcd.cambio(id_cambio) ON DELETE CASCADE,
  id_modulo         INTEGER NOT NULL REFERENCES gcd.modulo(id_modulo),
  id_proceso        INTEGER REFERENCES gcd.proceso(id_proceso),
  tipo              gcd.tipo_impacto NOT NULL DEFAULT 'directo',
  descripcion       TEXT,
  requiere_prueba   BOOLEAN NOT NULL DEFAULT TRUE,
  estado            gcd.estado_impacto NOT NULL DEFAULT 'pendiente',
  id_validador      INTEGER REFERENCES gcd.persona(id_persona),
  validador_nombre  VARCHAR(150),
  evidencia         TEXT,
  fecha_validacion  TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gcd_impacto_cambio ON gcd.impacto(id_cambio);
CREATE INDEX IF NOT EXISTS idx_gcd_impacto_modulo ON gcd.impacto(id_modulo);
```

### 3.3 Mapa de dependencias (`gcd.dependencia`)

Conocimiento estructural: qué módulos suelen verse afectados por otro.

```sql
CREATE TABLE IF NOT EXISTS gcd.dependencia (
  id_dependencia    SERIAL PRIMARY KEY,
  id_modulo_origen  INTEGER NOT NULL REFERENCES gcd.modulo(id_modulo) ON DELETE CASCADE,
  id_modulo_destino INTEGER NOT NULL REFERENCES gcd.modulo(id_modulo) ON DELETE CASCADE,
  motivo            VARCHAR(200),
  fuerza            gcd.fuerza_dependencia NOT NULL DEFAULT 'media',
  activo            BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id_modulo_origen, id_modulo_destino),
  CHECK (id_modulo_origen <> id_modulo_destino)
);
```

---

## 4. Reglas del flujo (gates)

Se agregan validaciones a la máquina de estados existente en `gcd.service.ts`:

| Transición | Regla nueva |
|---|---|
| `en_desarrollo → en_pruebas` | Debe existir **al menos 1** fila en `gcd.impacto` |
| `en_pruebas → validado_tester` | Ningún impacto con `requiere_prueba = TRUE` puede quedar en `pendiente` |
| `validado_gerencia → documentado` | Sin cambios (sigue exigiendo documentación) |
| `documentado → publicado` | Todos los impactos en `probado` o `no_aplica` |
| `publicado → cerrado` | Igual que el anterior |

Mensaje de error sugerido:

> No se puede aprobar: el módulo **SIN Inventario** sigue en estado «pendiente».
> Complete la matriz de impacto o márquelo como «no aplica» con justificación.

`no_aplica` exige `evidencia` o `descripcion` no vacía (justificación obligatoria).

---

## 5. Sugerencia automática

### 5.1 Por mapa de dependencias

Al seleccionar el módulo del cambio, el sistema propone:

```sql
SELECT md.id_modulo, md.nombre, d.fuerza, d.motivo
  FROM gcd.dependencia d
  JOIN gcd.modulo md ON md.id_modulo = d.id_modulo_destino
 WHERE d.id_modulo_origen = $1 AND d.activo
 ORDER BY CASE d.fuerza WHEN 'alta' THEN 1 WHEN 'media' THEN 2 ELSE 3 END;
```

### 5.2 Por historial real

Con cada cambio cerrado se acumula evidencia de qué se probó realmente:

```sql
SELECT i.id_modulo, m.nombre, COUNT(*) AS veces
  FROM gcd.impacto i
  JOIN gcd.cambio c ON c.id_cambio = i.id_cambio
  JOIN gcd.modulo m ON m.id_modulo = i.id_modulo
 WHERE c.estado = 'cerrado'
   AND c.id_modulo = $1
   AND i.estado = 'probado'
 GROUP BY i.id_modulo, m.nombre
 ORDER BY veces DESC
 LIMIT 10;
```

A los pocos meses el sistema puede afirmar: *«en el 82 % de los cambios de SCG se validó
también SIN Inventario»*.

---

## 6. KPI de impacto omitido

Cruce con Soporte/Mantis: una incidencia posterior a la publicación, en un módulo que **no
estaba declarado** en la matriz, es una omisión de impacto.

```sql
WITH publicados AS (
  SELECT c.id_cambio, c.id_version, v.fecha_publicacion
    FROM gcd.cambio c
    JOIN gcd.version v ON v.id_version = c.id_version
   WHERE c.estado = 'cerrado' AND v.fecha_publicacion IS NOT NULL
),
declarados AS (
  SELECT i.id_cambio, m.codigo
    FROM gcd.impacto i
    JOIN gcd.modulo m ON m.id_modulo = i.id_modulo
   WHERE i.estado = 'probado'
)
SELECT COUNT(*) FILTER (WHERE d.codigo IS NULL) AS omitidos,
       COUNT(*) AS total
  FROM sigespweb.tickets t
  JOIN sigespweb.ticket_categories tc ON tc.id = t.category_id
  JOIN publicados p ON t.created_at > p.fecha_publicacion
  LEFT JOIN declarados d ON d.id_cambio = p.id_cambio AND d.codigo = tc.codigo
 WHERE t.created_at <= (p.fecha_publicacion + INTERVAL '30 days');
```

> Ajustar la ventana (30 días) y la fuente del módulo: hoy Soporte ya tiene códigos
> `SCG`, `SPG`, `SCA`, `SIN`, `SNM` en `ticket_categories.codigo`.

Indicador para el dashboard:

```
Tasa de impacto omitido = omitidos / total de cambios publicados
```

---

## 7. Endpoints propuestos (`/api/v1/gcd`)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/cambios/:id/impacto` | Matriz del cambio |
| POST | `/cambios/:id/impacto` | Agregar fila |
| PATCH | `/impacto/:id` | Cambiar estado / evidencia |
| DELETE | `/impacto/:id` | Quitar fila |
| GET | `/cambios/:id/impacto/sugerencias` | Dependencias + historial |
| GET | `/dependencias` | Mapa completo |
| POST | `/dependencias` | Crear relación |
| DELETE | `/dependencias/:id` | Quitar relación |
| GET | `/dashboard/impacto-omitido` | KPI cruzado con Soporte |

Permisos: reutilizar `P('cambios', ...)`; el KPI en `P('dashboard')`.

---

## 8. Interfaz

1. **Nueva pestaña «Impacto»** en `cambio-detalle`, junto a Información / Documentación / Validaciones / Bitácora / Mantis.
   - Tabla: módulo, proceso, tipo, requiere prueba, estado, validador, evidencia.
   - Botón «+ Agregar módulo afectado» con sugerencias precargadas.
   - Contador visible: `3 de 5 probados`.
2. **Badge en el listado de cambios**: icono de alerta si hay impactos pendientes.
3. **Dashboard**: tarjeta «Impacto omitido» y «Cambios con matriz completa».
4. **Catálogos → Dependencias**: pantalla simple origen → destino + fuerza + motivo.

---

## 9. Fases y estimación

| Fase | Contenido | Estimado |
|---|---|---|
| 1 | Tabla `gcd.impacto`, endpoints, pestaña y gates | 1 día |
| 2 | `gcd.dependencia`, sugerencias y pantalla de catálogo | 1 día |
| 3 | KPI de impacto omitido cruzado con Soporte/Mantis | 1 – 1.5 días |

---

## 10. Decisiones pendientes

1. ¿La matriz se exige también para `bugfix` menores o solo para `nuevo`/`mejora`?
   (Recomendado: siempre, pero `bugfix` permite marcar todo como `no_aplica` con justificación.)
2. ¿Quién puede marcar `probado`: solo el tester asignado o cualquier usuario con permiso de actualizar?
3. ¿El KPI usa la categoría del ticket, el campo Mantis «MODULOS ERP», o ambos?
4. ¿Se siembra el mapa de dependencias inicial con criterio de los consultores senior
   (taller de 1–2 horas) o se deja crecer solo con el historial?

---

## 11. Datos previos necesarios

- Cargar en `gcd.modulo` los códigos reales: `SCG`, `SPG`, `SCA`, `SIN`, `SNM`.
- Categorizar las incidencias en Soporte (hoy: 13 tickets sin categoría), requisito
  para que el KPI de impacto omitido sea medible.
