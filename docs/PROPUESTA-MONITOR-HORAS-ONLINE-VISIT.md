# Propuesta: `online = 1` y `visit = 0` en actividades generadas por el Monitor de Horas

**Fecha:** 2026-12-03
**Estado:** implementado (solo nuevas generaciones)
**Módulo:** SGH → Monitor de Horas → Procesar resumen
**Tablas:** `sgh_activity` (`visit`) y `sgh_dt_activity` (`online`)

> **Requisito final:** las actividades que se generan desde el Monitor de Horas
> deben nacer con **`online = 1`** (trabajo remoto) y **`visit = 0`**. No se
> modifican los registros históricos; aplica a las nuevas generaciones.

---

## 1. Flujo actual

El botón **Procesar** de un resumen (`POST /sgh/monitor-horas/summary/:id/process`)
ejecuta `MonitorHorasService.processSummary` y crea la actividad con
`ActividadesService.create`:

```ts
const actividad = await this.actividades.create({
  ...
  visit: 0,                       // ya explícito
  detalles: horas > 0 ? [{
    idItemActivity: summary.idItemActivity,
    idProcess: summary.idProcess,
    hours: horas,
    note: nota,
    online: 1,                    // nuevo: monitor = remoto
  }] : [],
});
```

`ActividadesService.create` aplica:

```ts
visit: dto.visit ?? 0,            // sgh_activity.visit
online: d.online ?? 0,            // sgh_dt_activity.online
```

La base tiene ambos campos con default `0`:

| Tabla | Campo | Default | Nulable |
|---|---|---|---|
| `sgh_activity` | `visit` | `0` | sí |
| `sgh_dt_activity` | `online` | `0` | sí |

Antes del cambio, `processSummary` no enviaba `online`, por lo que las nuevas
actividades quedaban en `0`. El cambio hace explícito `online: 1`.

---

## 2. Evidencia en la base actual

Actividades vinculadas a un resumen del monitor (`sgh_scrin_summary.id_activity`):

| Métrica | Valor |
|---|---|
| Actividades generadas | 121 |
| Detalles generados | 121 |
| Actividades con `visit <> 0` | **0** |
| Detalles con `online = 1` | 55 (generados 30/09 y 01/10) |
| Detalles con `online = 0` | 66 (generados después) |

Los 55 con `online = 1` ya coinciden con el requisito corregido. Los 66 con
`online = 0` son históricos y **no se corrigen** por decisión del usuario
(solo nuevas generaciones). `visit` ya está en 0 en las 121.

---

## 3. Cambio implementado

En `backend/src/sgh/monitor-horas.service.ts`, dentro de `processSummary`:

```ts
detalles:
  horas > 0
    ? [
        {
          idItemActivity: summary.idItemActivity,
          idProcess: summary.idProcess,
          hours: horas,
          note: nota,
          online: 1, // Monitor: trabajo remoto
        },
      ]
    : [],
```

`visit: 0` se mantiene explícito en la cabecera. No se toca
`ActividadesService.create`: su default `?? 0` sigue siendo correcto para
actividades manuales y otros orígenes.

No hay migración de esquema ni limpieza de datos históricos.

---

## 4. Pruebas

| Prueba | Esperado |
|---|---|
| Procesar un resumen nuevo | `sgh_activity.visit = 0` y `sgh_dt_activity.online = 1` |
| Actividad manual (formulario) | Conserva el valor que el usuario elija; default 0 |
| Reporte → filtro Modalidad | Las nuevas actividades del monitor salen como **Online** |
| Históricos | No se modifican |
| Build backend | correcto |

Consulta de control para una actividad generada:

```sql
SELECT a.id_activity, a.visit, dt.online
FROM sgh_activity a
JOIN sgh_dt_activity dt ON dt.id_activity = a.id_activity
JOIN sgh_scrin_summary s ON s.id_activity = a.id_activity
WHERE s.id_activity = :idActivity;
```

---

## 5. Impacto

- **Reporte de actividades:** el filtro "Modalidad" usa
  `COALESCE(dt.online, 0)`. Las nuevas actividades del monitor contarán como
  **Online**.
- **Históricos:** los 66 detalles con `online = 0` siguen contando como
  **Presencial**; si más adelante se quieren alinear, se puede ejecutar un
  `UPDATE` limitado a `sgh_scrin_summary.id_activity`.
- **Formulario:** sigue permitiendo cambiar Online/Visita al editar. La regla
  aplica al generar, no de forma permanente.
- **Otros orígenes:** sin cambios.

---

## 6. Decisiones

1. **Valor de `online`:** 1 para actividades del monitor (corregido por el usuario).
2. **`visit`:** 0.
3. **Históricos:** solo nuevas generaciones; no se corrigen los 66 con `online = 0`.
4. **Formulario:** se mantiene editable después de generar.

---

## 7. Archivos

```
backend/src/sgh/monitor-horas.service.ts   # online: 1 explícito
docs/PROPUESTA-MONITOR-HORAS-ONLINE-VISIT.md
```
