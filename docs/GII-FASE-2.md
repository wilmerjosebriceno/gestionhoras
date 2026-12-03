# GII en gestionsigesp — Fase 2 implementada

**Fecha:** 2026-11-18
**Estado:** tickets de Soporte vinculados al grafo, checklist por ticket y registro de pruebas.

---

## 1. Qué se hizo

| Componente | Resultado |
|---|---|
| Listado de incidencias | tickets de `sigespweb.tickets` con avance del checklist |
| Ficha de impacto | ticket + checklist + estado de cada módulo |
| Generación por ticket | módulo/proceso/evento → snapshot en `gii.impacto` |
| Registro de pruebas | probado / descartado / no aplica, con justificación |
| Vínculo | `gii.incidente.ticket_id` + `mantis_id` |

La incidencia canónica es el **ticket de Soporte**; Mantis queda como origen
(`gii.incidente.origen = 'soporte'`).

---

## 2. API

| Método | Ruta | Permiso | Función |
|---|---|---|---|
| GET | `/api/v1/gii/incidencias?texto=&limite=` | `GII/incidencias` | tickets con avance |
| GET | `/api/v1/gii/incidencias/:id` | `GII/incidencias` | ficha del ticket |
| POST | `/api/v1/gii/incidencias/:id/checklist` | `GII/incidencias:insertar` | genera y guarda checklist |
| PATCH | `/api/v1/gii/impactos/:id` | `GII/incidencias:actualizar` | estado + justificación |

Cuerpo para generar:

```json
{ "proceso": "PROC-SCG-001", "profundidad": 2 }
```

Cuerpo para actualizar:

```json
{ "estado": "probado", "justificacion": "Probado en ambiente de pruebas" }
```

---

## 3. Pantallas

### Listado `/gii/incidencias`

- Buscador por número, título o cliente.
- Columnas: ticket, título, cliente, estado, Mantis, avance, abrir.
- Barra de avance y pendientes por ticket.

### Ficha `/gii/incidencias/:id`

- Cabecera del ticket (número, cliente, solicitante, Mantis, fecha, estado).
- KPIs: módulos del checklist, pendientes, probados, avance.
- Generador: módulo → proceso → evento + profundidad.
- Tabla del checklist: módulo, regla, nivel, escenarios, estado, justificación, guardar.

Regla de negocio: **descartar exige justificación de 15 caracteres o más**.
El backend responde `400` si no se cumple; la UI lo advierte antes de enviar.

---

## 4. Modelo de vínculo

```
sigespweb.tickets
├── id
├── mantis_issue_id ─────────────┐
└── ...                          │
                                 ▼
gii.incidente
├── mantis_id  (único)      ← 26149
├── ticket_id  (nuevo)      ← 27
├── origen     ('soporte')
├── modulo_codigo
└── artefacto_raiz_tipo/codigo (modulo | clase)
        │
        ▼
gii.impacto (checklist persistido)
├── nodo_tipo = 'modulo'
├── nodo_codigo
├── regla_codigo
├── profundidad
├── estado ('pendiente' | 'probado' | 'descartado' | 'no_aplica')
├── justificacion
└── confirmado_por
```

Si el ticket no tiene Mantis, se usa la clave sintética `SOPORTE-<ticket_id>`.
Si el ticket ya tiene una incidencia importada de Mantis, se **reutiliza** y se
le asigna el `ticket_id`.

---

## 5. Verificación real

Ticket **INC-2026-000027** (Mantis 26149):

| Acción | Resultado |
|---|---|
| Generar checklist de `PROC-SCG-001` | 20 módulos, 9 directos, 11 propagados |
| Marcar `Compras y Obras` como probado | persistido |
| Descartar sin justificación | **HTTP 400** |
| Descartar con justificación válida | persistido |
| Ficha tras cambios | 20 total, 16 pendientes, 3 probados, 1 descartado, **20%** |
| Listado | muestra `3/20 probados · 20%` |
| Consola del navegador | sin errores |

---

## 6. Defectos encontrados y corregidos

### 6.1 Restricción de `artefacto_raiz_tipo`

La columna solo admite `modulo | clase | funcionalidad | artefacto`. El servicio
guardaba `proceso`, lo que violaba el `CHECK` y devolvía **500**.

Corrección: se guarda la raíz válida más específica:

| Selección | Raíz guardada |
|---|---|
| evento | `clase` (su `clase_codigo`) |
| clase | `clase` |
| proceso | `modulo` |
| módulo | `modulo` |

### 6.2 TypeORM devuelve `[filas, afectadas]` en `UPDATE ... RETURNING`

`dataSource.query()` no devuelve solo las filas en un `UPDATE` con `RETURNING`:
devuelve una tupla `[rows, rowCount]`. El endpoint respondía un **array** en
lugar de un objeto.

Corrección:

```ts
const filas = Array.isArray(resultado[0]) ? resultado[0] : resultado;
```

Aplica a cualquier `UPDATE ... RETURNING` con TypeORM en este proyecto.

---

## 7. Pendiente

| Tema | Estado |
|---|---|
| Evidencia de ejecución (`gii.ejecucion`) | no implementado |
| Sincronización batch desde Mantis | se mantiene el importador de la extracción |
| Cierre del ticket con 0 pendientes | regla de negocio pendiente en Soporte |
| Permisos de `incidencias` para consultores | asignar en Seguridad |
| Grafo del objetivo `GESTIONSIGESP` | pendiente de extracción |

## 8. Fase 3

Implementada: administración del grafo, import/export CSV y métricas.
Ver `GII-FASE-3.md`.
