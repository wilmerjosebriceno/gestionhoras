# Propuesta: módulo GII dentro de gestionsigesp

**Objetivo:** incorporar la Gestión de Impacto Integrado como un módulo nativo de `gestionsigesp`
(NestJS + Angular), usando la base `db_gestionhoras_sigesp` y reutilizando Mantis y Soporte.

---

## 1. Contexto actual del proyecto

| Componente | Estado |
|---|---|
| Backend | NestJS, puerto **3001**, DB `db_gestionhoras_sigesp` (5434) |
| Frontend | Angular con lazy modules y `PermisoGuard` |
| Módulos existentes | auth, usuarios, grupos, permisos, auditoría, sistemas, sgh, cotizaciones, agente, ayuda, **mantis**, **soporte**, gpi, gcd |
| Mantis | `MantisClientService` + `MantisService` (filtros, proyectos, consultar, resumen, analizar) |
| Soporte | tickets en `sigespweb.tickets` con `mantis_issue_id`, SLA, alertas |
| Patrón de esquema | `gpi` y `gcd` crean su propio schema en `onApplicationBootstrap` |
| Permisos | `@RequierePermiso({ sistema, pagina, permiso })` + `PermisosGuard` |

Conclusión: existe todo lo necesario para que GII sea un módulo más, sin infraestructura nueva.

---

## 2. Decisión de diseño: grafo multi-objetivo

El grafo no pertenece a `gestionsigesp`: es **conocimiento sobre un sistema analizado**.

Se agrega la tabla `gii.objetivo`:

| Campo | Ejemplo |
|---|---|
| `codigo` | `SIGESP-ERP-V3` |
| `nombre` | SIGESP ERP v3 |
| `cliente` | INTT |
| `version` | 2026 |
| `ruta_codigo` | `/var/www/SigespERPv3/php` |

Y se agrega `objetivo_codigo` a `gii.modulo`, `gii.proceso`, `gii.evento` y `gii.relacion`.

Fase 1: un solo objetivo (`SIGESP-ERP-V3`). Fase 2: se puede correr el extractor sobre
`gestionsigesp` y registrarlo como `GESTIONSIGESP`, sin tocar el esquema.

---

## 3. Arquitectura destino

```
┌──────────────────────────────┐
│ frontend /gii                │  Consulta · Ficha · Incidencias · Admin · Métricas
│ Angular lazy module          │
└──────────────┬───────────────┘
               │ JWT + PermisoGuard
┌──────────────▼───────────────┐
│ backend/src/gii              │  GiiModule
│ controller · service · dto   │
│ schema.service · importer    │
└──────┬───────────────┬───────┘
       │ TypeORM       │ HTTP
┌──────▼──────┐  ┌─────▼──────────────┐
│ gii schema  │  │ MantisClientService │
│ (PostgreSQL)│  │ Soporte tickets     │
└─────────────┘  └────────────────────┘
```

---

## 4. Base de datos: `db_gestionhoras_sigesp` → esquema `gii`

### 4.1 Migración inicial

El esquema `gii` actual es autocontenido (sin claves foráneas hacia `public`), así que se traslada limpio:

```bash
pg_dump -h localhost -p 5434 -U postgres -n gii -Fc -f gii.dump db_intt_2026
pg_restore -h localhost -p 5434 -U postgres -d db_gestionhoras_sigesp \
  --no-owner --no-privileges gii.dump
```

Tamaño actual: **~10 MB**. No afecta las tablas de SGH, COT ni Soporte.

### 4.2 Tablas existentes (21)

| Grupo | Tablas |
|---|---|
| Conocimiento | `modulo`, `clase`, `artefacto`, `funcionalidad`, `proceso`, `proceso_clase`, `evento`, `evento_artefacto`, `relacion`, `regla` |
| Operación | `incidente`, `impacto`, `ejecucion`, `escenario`, `escenario_cobertura` |
| Mantis | `mantis_nota`, `mantis_archivo` |
| Carga | `stg_*` (se pueden eliminar tras importar) |

### 4.3 Cambios propuestos

| Cambio | Motivo |
|---|---|
| Nueva tabla `gii.objetivo` | Soportar varios sistemas/clientes |
| Columna `objetivo_codigo` en `modulo`, `proceso`, `evento`, `relacion` | Aislar cada grafo |
| `gii.incidente.ticket_id` (nullable) | Vincular con `sigespweb.tickets` |
| `gii.incidente.origen` (`mantis` \| `soporte`) | Trazabilidad |
| Índices en `evento.clase_codigo`, `proceso.modulo_codigo`, `relacion(destino_*)` | Rendimiento |
| Registro del sistema `GII` en `sec_sistema` y páginas en permisos | Control de acceso |

> `synchronize: false` ya está configurado: el esquema se maneja con DDL idempotente, igual que GPI y GCD.

---

## 5. Backend: `backend/src/gii`

```
backend/src/gii/
├── gii.module.ts
├── gii.controller.ts
├── gii.service.ts
├── gii-schema.service.ts          DDL idempotente + seed de sistema/páginas
├── gii-importer.service.ts        Importa CSV y sincroniza Mantis
├── entities/
│   ├── gii-objetivo.entity.ts
│   ├── gii-modulo.entity.ts
│   ├── gii-clase.entity.ts
│   ├── gii-artefacto.entity.ts
│   ├── gii-relacion.entity.ts
│   ├── gii-proceso.entity.ts
│   ├── gii-evento.entity.ts
│   ├── gii-incidente.entity.ts
│   ├── gii-impacto.entity.ts
│   └── gii-escenario.entity.ts
└── dto/
    ├── consultar-impacto.dto.ts
    ├── generar-checklist.dto.ts
    ├── actualizar-impacto.dto.ts
    └── sincronizar-mantis.dto.ts
```

Registrar en `app.module.ts` y las entidades en `config/database.config.ts`.

### 5.1 Endpoints

| Método | Ruta | Permiso | Función |
|---|---|---|---|
| GET | `/gii/modulos` | `GII/impacto:seleccionar` | Módulos con procesos/eventos |
| GET | `/gii/procesos?modulo=` | `GII/impacto:seleccionar` | Procesos documentados o clases |
| GET | `/gii/eventos?proceso=` | `GII/impacto:seleccionar` | Métodos con tablas |
| POST | `/gii/checklist` | `GII/impacto:seleccionar` | Genera checklist (evento/proceso/clase/módulo) |
| GET | `/gii/escenarios?modulo=` | `GII/impacto:seleccionar` | Escenarios de regresión |
| POST | `/gii/incidencias/sincronizar` | `GII/incidencias:gestionar` | Trae de Mantis y vincula tickets |
| GET | `/gii/incidencias/:id/ficha` | `GII/incidencias:seleccionar` | Ficha de impacto |
| POST | `/gii/incidencias/:id/impactos` | `GII/incidencias:gestionar` | Guardar checklist en el ticket |
| PATCH | `/gii/impactos/:id` | `GII/incidencias:gestionar` | Probado / descartado + justificación |
| POST | `/gii/impactos/:id/ejecuciones` | `GII/incidencias:gestionar` | Evidencia de prueba |
| GET | `/gii/metricas` | `GII/metricas:seleccionar` | Cobertura, omisión, reincidencia |
| POST | `/gii/relaciones` | `GII/admin:gestionar` | Alta de relación (curaduría) |
| PATCH | `/gii/relaciones/:id` | `GII/admin:gestionar` | Confianza / baja lógica |
| POST | `/gii/importar` | `GII/admin:gestionar` | Carga CSV del extractor |

### 5.3 Importación

- **Grafos**: se mantiene el extractor Node actual (`scan-sigesp.js`, `build-graph.js`, `extract-events.js`, `parse-docs.js`).
  Salida CSV → `POST /gii/importar` o comando `npm run gii:import`.
- **Mantis**: se reutiliza `MantisClientService`; no se duplica el cliente HTTP.
  El sincronizador trae incidencias, notas y archivos, y las cruza con `sigespweb.tickets.mantis_issue_id`.

---

## 6. Frontend: `frontend/src/app/gii`

```
frontend/src/app/gii/
├── gii.module.ts
├── gii.routes.ts
├── impacto/consulta-impacto.component.ts|html
├── incidencias/incidencias-list.component.ts|html
├── incidencias/ficha-impacto.component.ts|html
├── admin/relaciones.component.ts|html
├── metricas/metricas.component.ts|html
└── services/gii.service.ts
```

Ruta en `app.module.ts`:

```ts
{ path: 'gii', canActivate: [PermisoGuard],
  loadChildren: () => import('./gii/gii.module').then(m => m.GiiModule) }
```

Y una tarjeta en `modulos-dashboard` con icono e identificador `GII`.

### Pantallas

1. **Consulta de impacto** — 3 selects (módulo → proceso → evento), KPIs, tabla de módulos,
   panel de escenarios, imprimir y exportar CSV. Es la pantalla actual de `impacto/`, pero nativa.
2. **Incidencias** — lista de tickets con estado del checklist y % de avance.
3. **Ficha de impacto** — por ticket: módulos, reglas, escenarios, evidencia y cierre.
4. **Administración** — relaciones del grafo, confianza, fuentes, procesos y eventos.
5. **Métricas** — cobertura por módulo, omisión, reincidencia, tiempo de análisis.

---

## 7. Integración con Soporte (la pieza que cierra el ciclo)

```
Ticket creado en Soporte
   → se envía/vincula con Mantis (ya existe mantis_issue_id)
   → GII genera checklist a partir del módulo/proceso
   → el consultor prueba o descarta cada módulo
   → se guarda en gii.impacto con evidencia
   → el cierre del ticket exige 0 pendientes
```

No hay que cambiar la operación: el consultor trabaja donde ya trabaja.

---

## 8. Fases y esfuerzo

| Fase | Alcance | Duración |
|---|---|---|
| **0. Migración** | schema `gii` en `db_gestionhoras_sigesp`, objetivo, permisos, entidades | 2–3 días |
| **1. Consulta** | endpoints de lectura + pantalla de 3 selects + escenarios | 1 semana |
| **2. Incidencias** | sincronización Mantis, ficha, guardar impactos, ejecuciones | 1,5–2 semanas |
| **3. Admin y métricas** | CRUD de relaciones, importador, tablero, multi-objetivo | 2 semanas |

**Total estimado:** 4–6 semanas con 1 desarrollador full-stack y apoyo funcional del experto.

---

## 9. Riesgos

| Riesgo | Mitigación |
|---|---|
| Dos bases con `gii` desincronizadas | `db_gestionhoras_sigesp` es la única dueña; `db_intt_2026` queda como origen de extracción |
| El grafo se desactualiza | Re-ejecutar extractores por release; botón de importación en admin |
| Ruido en el checklist | Mantener `escribe` vs `lee` y la confianza; `ins` solo por regla |
| Permisos mal asignados | Seed de `GII` con páginas separadas (impacto, incidencias, admin, métricas) |
| Mantis caído | La sincronización es batch; GII funciona con datos locales |
| Cambios de esquema en producción | DDL idempotente al estilo `gpi-schema.service` |

---

## 10. Qué falta confirmar

1. ¿El GII analizará **solo SIGESP ERP v3** o también `gestionsigesp` como segundo objetivo?
2. ¿La incidencia canónica es **Mantis** o el **ticket de Soporte**? (recomendado: ticket de Soporte, con Mantis como origen)
3. ¿Los consultores que usarán GII son los mismos usuarios de `gestionsigesp`?
4. ¿Autorizas crear el esquema `gii` en `db_gestionhoras_sigesp` y registrar el sistema `GII` en permisos?

---

## 11. Recomendación

Empezar por **Fase 0 + Fase 1**: migrar el esquema, montar el backend de lectura y la pantalla de
consulta dentro de `gestionsigesp`. Eso ya deja el sistema usable y demuestra valor sin tocar
Soporte ni permisos complejos.
