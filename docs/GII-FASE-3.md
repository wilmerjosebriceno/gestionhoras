# GII en gestionsigesp — Fase 3 implementada

**Fecha:** 2026-11-18
**Estado:** administración del grafo (curaduría, import/export CSV) y métricas operativas.

---

## 1. Qué se hizo

| Componente | Resultado |
|---|---|
| Estado del grafo | objetivos con modulos, eventos, escrituras y relaciones |
| Curaduría | alta, edición, confianza, fuente y baja lógica de relaciones |
| Import/Export | CSV editable de relaciones, con validación de códigos |
| Métricas | cobertura, omisión, reincidencia, incidencias e impactos por módulo |
| Pantallas | `/gii/admin` y `/gii/metricas` completas |

---

## 2. API

### Administración

| Método | Ruta | Permiso | Función |
|---|---|---|---|
| GET | `/api/v1/gii/admin/estado` | `GII/admin` | estado del grafo por objetivo |
| GET | `/api/v1/gii/admin/relaciones` | `GII/admin` | listado paginado y filtrado |
| POST | `/api/v1/gii/admin/relaciones` | `GII/admin:insertar` | alta o upsert |
| PATCH | `/api/v1/gii/admin/relaciones/:id` | `GII/admin:actualizar` | confianza, fuente, justificación, baja lógica |
| GET | `/api/v1/gii/admin/relaciones/export` | `GII/admin` | CSV completo |
| POST | `/api/v1/gii/admin/relaciones/import` | `GII/admin:insertar` | importación CSV |

Filtros del listado: `tipo_relacion`, `fuente`, `confianza`, `texto`, `pagina`, `limite`.

### Métricas

| Método | Ruta | Función |
|---|---|---|
| GET | `/api/v1/gii/metricas/resumen` | indicadores globales |
| GET | `/api/v1/gii/metricas/cobertura` | cobertura por módulo |
| GET | `/api/v1/gii/metricas/omision` | descartes sin justificación |
| GET | `/api/v1/gii/metricas/reincidencia` | artefactos con incidencias repetidas |
| GET | `/api/v1/gii/metricas/incidencias-modulo` | incidencias por módulo reportado |
| GET | `/api/v1/gii/metricas/impactos-modulo` | impactos y estados por módulo |

---

## 3. Pantallas

### `/gii/admin`

- Tarjetas de estado por objetivo.
- Formulario de relación: origen/destino (tipo + código), tipo, fuente, confianza, justificación.
- En edición solo se modifican justificación, fuente, confianza y vigencia.
- Filtros por tipo, fuente, confianza y texto.
- Exportar CSV / Importar CSV.
- Baja lógica (no se borra historia).

### `/gii/metricas`

- KPIs: eventos, escrituras, escenarios, incidencias, impactos, pendientes, omisiones, tickets con checklist.
- Cobertura por módulo con estado `cubierta | baja | sin_cobertura`.
- Descartes sin justificación.
- Reincidencia por artefacto.
- Incidencias por módulo reportado.
- Impactos registrados por módulo.

---

## 4. Validaciones de curaduría

Al crear o importar una relación se verifica que:

1. `origen_tipo` y `destino_tipo` estén entre `modulo | clase | funcionalidad | artefacto | escenario`.
2. `tipo_relacion` sea uno de los diez tipos permitidos.
3. `fuente` y `confianza` sean válidas.
4. Los códigos de origen y destino **existan** en el grafo.

Ejemplo de importación con error:

```text
2 leídas · 1 insertada · 0 actualizadas · 1 error
Línea 3: origen no existe: modulo NOEXISTE
```

La importación es transaccional y acepta hasta 5.000 filas por archivo.

---

## 5. Verificación real

| Prueba | Resultado |
|---|---|
| Estado del grafo | SIGESP: 22 módulos, 10.966 eventos, 2.197 escrituras, 6.528 relaciones |
| Listado filtrado (`CFG_COMPROBANTE`) | 41 coincidencias, paginación de 10 |
| Alta de relación | id 19001 creada |
| Edición de confianza | `media → alta` persistido |
| Exportación | 6.527 filas, 720 KB |
| Importación | 2 leídas, 1 insertada, 1 rechazada por código inexistente |
| Métricas | 22 módulos en cobertura, 20 en incidencias, 21 en impactos |
| UI admin | 25 filas por página, formulario operativo, sin errores |
| UI métricas | KPIs y 3 tablas renderizadas, sin errores |

Los datos de prueba (relaciones `usa` y `comparte_tabla`) quedaron **inactivos**.

---

## 6. Notas técnicas

- El límite del body JSON se amplió a **5 MB** en `main.ts` para la importación CSV.
- `UPDATE ... RETURNING` en TypeORM devuelve `[filas, afectadas]`; el servicio lo normaliza.
- La baja es lógica (`activo = false`): las funciones de impacto la ignoran.
- Las métricas de cobertura consideran `escenarios < 3` como cobertura baja.

---

## 7. Pendiente

| Tema | Estado |
|---|---|
| Evidencia de ejecución (`gii.ejecucion`) | no implementado |
| Filtro por objetivo en la pantalla de admin | la API lo soporta, la UI usa el global |
| Permisos de `admin` y `metricas` para no administradores | asignar en Seguridad |
| Grafo del objetivo `GESTIONSIGESP` | **completado** (`GII-OBJETIVO-GESTIONSIGESP.md`) |
