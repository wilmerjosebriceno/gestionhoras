# GII en gestionsigesp — Fase 1 implementada

**Fecha:** 2026-11-18
**Estado:** consulta de impacto completa dentro de gestionsigesp, sin dependencia del prototipo PHP.

---

## 1. Qué se hizo

| Componente | Resultado |
|---|---|
| API de lectura | `procesos`, `eventos`, `checklist`, `relaciones`, `escenarios` |
| Pantalla de consulta | 3 selects (módulo → proceso → evento), profundidad, KPIs y 3 paneles |
| Exportación | copiar CSV e imprimir |
| Delegación | los eventos muestran los métodos llamados que escriben (`↳`) |
| Integración | panel de módulos con **Depende de**, además de origen/llama/llamado/escribe/lee |

---

## 2. Endpoints

| Método | Ruta | Permiso | Devuelve |
|---|---|---|---|
| GET | `/api/v1/gii/procesos?modulo=MOD-SCG` | `GII/impacto` | procesos documentados con eventos y escrituras |
| GET | `/api/v1/gii/eventos?proceso=PROC-SCG-001` | `GII/impacto` | eventos directos y delegados |
| GET | `/api/v1/gii/eventos?clase=CLA-SCG-...` | `GII/impacto` | eventos de una clase |
| POST | `/api/v1/gii/checklist` | `GII/impacto` | módulos a probar, con regla y profundidad |
| GET | `/api/v1/gii/relaciones?evento=...` | `GII/impacto` | módulos y procesos documentados relacionados |
| GET | `/api/v1/gii/escenarios?modulo=MOD-SCG` | `GII/impacto` | escenarios de regresión |

Cuerpo del checklist:

```json
{ "evento": "EVT-...", "profundidad": 2 }
{ "proceso": "PROC-SCG-001", "profundidad": 2 }
{ "clase": "CLA-SCG-...", "profundidad": 2 }
{ "modulo": "MOD-SCG", "profundidad": 2 }
```

Devuelve `origen` y la lista de módulos. Responde **200** (no 201): es una consulta.

---

## 3. Pantalla

`/gii/impacto`:

1. **Objetivo** (SIGESP ERP v3 / gestionsigesp).
2. **Módulo** → **Proceso** → **Evento** (opcional).
3. **Profundidad** (1 directo, 2 propagado, 3 amplio).
4. **Generar checklist**, **Copiar CSV**, **Imprimir**.

Resultado:

| Bloque | Contenido |
|---|---|
| KPIs | módulos a revisar, impacto directo, propagado, escenarios |
| Checklist | prioridad, módulo, regla (R1/R6), nivel, escenarios, ver escenarios |
| Escenarios | casos de regresión del módulo seleccionado |
| Módulos relacionados | origen, llama a, llamado por, escribe/lee tabla, depende de |
| Procesos documentados | directo, invoca, invocado |

El filtro **Solo con impacto** deja únicamente los módulos que requieren prueba.

---

## 4. Verificación real

Caso `SCG → Comprobantes contables → procesarComprobante`:

| Indicador | Valor |
|---|---|
| Módulos a revisar | **20** |
| Impacto directo | 9 |
| Propagado | 11 |
| Escenarios disponibles | 209 |
| Módulos relacionados | 21 |
| Con “Solo con impacto” | 20 |
| Procesos documentados relacionados | 11 |

Todas las peticiones de la pantalla respondieron **200/201**, sin errores de consola.

---

## 5. Defecto encontrado y corregido: 304 Not Modified

Express agrega **ETag** a las respuestas. Al recargar la pantalla, el navegador revalidaba
con `If-None-Match` y recibía **304**. `HttpClient` de Angular solo considera exitosas las
respuestas 2xx, así que los datos desaparecían aunque la API estuviera bien.

Solución aplicada en `backend/src/main.ts`:

```ts
app.use('/api/v1/gii', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
```

Verificado: dos peticiones consecutivas devuelven **200** y `Cache-Control: no-store`.

> **Recomendación para el resto del portal:** el mismo patrón puede afectar a otros módulos
> que usan `HttpClient` y GET con ETag. Conviene revisar si los datos se pierden al recargar
> y, si ocurre, aplicar `no-store` o desactivar ETag (`app.disable('etag')`).

---

## 6. Defecto encontrado y corregido: módulo sin relación visible

El checklist incluía **Configuración (MOD-CFG)** porque llega por `depende_de`
(SCG → SFV → CFG), pero el panel de relaciones solo cubría escrituras y lecturas.
El filtro “Solo con impacto” mostraba 19 de 20.

Se agregó la relación **Depende de** al panel. Ahora el checklist y las relaciones son
consistentes (20 de 20).

---

## 7. Archivos

```
backend/src/gii/
├── gii.controller.ts        +5 endpoints, checklist responde 200
├── gii.service.ts           procesos, eventos, checklist, relaciones, escenarios
└── dto/gii.dto.ts           validacion de codigos MOD/CLA/EVT/PROC y profundidad 1..3

backend/src/main.ts          Cache-Control: no-store para /api/v1/gii

frontend/src/app/gii/
├── services/gii.service.ts  interfaces y metodos de Fase 1
└── impacto/
    ├── consulta-impacto.component.ts
    └── consulta-impacto.component.html
```

---

## 8. Pendiente

| Fase | Alcance |
|---|---|
| **2** | tickets de Soporte + Mantis, ficha de impacto, snapshot en `gii.impacto`, evidencia |
| **3** | importador en admin, curaduría de relaciones, métricas |
| — | extraer el grafo de **gestionsigesp** (segundo objetivo) |
| — | asignar las 4 páginas GII a los usuarios/consultores en Seguridad → Permisos |

## 9. Despliegue en producción

El grafo se publica en el VPS como **paquete SQL portable**, no copiando bases:

```bash
npm run gii:empaquetar     # genera backend/releases/gii-release-<fecha>/
# transferir al VPS y ejecutar:
bash cargar-grafo.sh
```

Detalle completo en `GII-DESPLIEGUE-VPS.md`.

## 10. Fase 2

Implementada: tickets de Soporte, ficha de impacto y registro de pruebas.
Ver `GII-FASE-2.md`.

## 11. Fase 3

Implementada: administración del grafo, import/export CSV y métricas.
Ver `GII-FASE-3.md`.
