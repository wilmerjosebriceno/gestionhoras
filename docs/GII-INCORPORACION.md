# GII en gestionsigesp — análisis y propuestas de incorporación

**Premisa:** la Gestión de Impacto Integrado (GII) **no es un sistema aparte**. Es **un módulo
adicional de `gestionsigesp`**, con su entrada en el menú, sus permisos, su ayuda y sus pantallas,
y sus datos viven en **la base del proyecto: `db_gestionhoras_sigesp`**.

Este documento analiza cómo encaja realmente en la arquitectura existente y propone tres formas
de incorporarlo, con una recomendación.

---

## 1. Radiografía del proyecto

### 1.1 Anatomía de un módulo (lo que hay que tocar)

Un módulo en `gestionsigesp` no es solo una carpeta: son **12 puntos de integración**.
Verificado sobre `gpi` y `gcd`, que son los dos módulos más recientes y completos.

| # | Punto | Archivo real | Obligatorio |
|---|---|---|---|
| 1 | Carpeta backend | `backend/src/<mod>/` (`module`, `controller`, `service`, `dto`) | Sí |
| 2 | Servicio de esquema | `backend/src/<mod>/<mod>-schema.service.ts` | Sí |
| 3 | Registro Nest | `backend/src/app.module.ts` | Sí |
| 4 | Árbol de permisos | `backend/permisos/xml/sec_arbol_<mod>.xml` | Sí |
| 5 | Ayuda en línea | `backend/ayuda/ayuda.json` (claves `<MOD>/<pagina>`) | Sí |
| 6 | Migración SQL canónica | `backend/src/migrations/<ts>-<mod>-schema.sql` | Sí |
| 7 | Carpeta frontend | `frontend/src/app/<mod>/` (module, rutas, componentes, service) | Sí |
| 8 | Ruta Angular | `frontend/src/app/app.module.ts` | Sí |
| 9 | Menú lateral | `frontend/src/app/core/config/menu.config.ts` | Sí |
| 10 | Mapa ruta → permiso | `frontend/src/app/core/config/permisos.map.ts` | Sí |
| 11 | Registro del sistema | `public.sec_sistema` (lo hace el schema service) | Sí |
| 12 | Accesos por usuario/grupo | `public.sec_acceso_user` / `sec_acceso_grupo` | Sí (si no es admin) |
| 13 | Icono del dashboard | `modulos-dashboard.component.ts` (`ICONS`) | Opcional |
| 14 | Herramientas del agente | `backend/src/agente/tools/<mod>.tools.ts` | Opcional |

### 1.2 Convenciones que hay que respetar

Leídas del código, no supuestas:

| Convención | Evidencia |
|---|---|
| **SQL crudo con `DataSource`**, no repositorios TypeORM | `gcd.service.ts` (838 líneas, todo `dataSource.query`) |
| **Sin entidades en `database.config.ts`** | `gcd` no tiene carpeta `entities/` ni aparece en el registro |
| **DDL idempotente en `onApplicationBootstrap`** | `gpi-schema.service.ts`, `gcd-schema.service.ts` |
| **Enums nativos de PostgreSQL** | `CREATE TYPE gcd.estado_cambio AS ENUM (...)` con `DO $$ ... EXCEPTION` |
| **Permisos por página** | `@RequierePermiso({ sistema, pagina, permiso })` + `P('pagina')` |
| **Admin omite permisos** | `permisos.service.ts`: `if (usuario.adminUser === 1) return true` |
| **`pagina` = identificador de componente**, no archivo PHP | comentario en `permisos.map.ts` |
| **Frontend no standalone** | `standalone: false` + `declarations` en el `NgModule` |
| **Tailwind directo en HTML** | `class="bg-white rounded-xl border border-gray-200 p-4"` |
| **API bajo `/api/v1`** | `environment.apiUrl = '/api/v1'` |
| **Errores con `SwalService`** | `gcd/dashboard.component.ts` |

### 1.3 Estado de la base del proyecto

```
db_gestionhoras_sigesp  (localhost:5434)
├── public       → sec_sistema, sec_acceso_user, sec_acceso_grupo, sec_user...
├── seguridad    → (heredado)
├── sigespweb    → tickets (con mantis_issue_id)
├── gpi          → Proyectos Internos
├── gcd          → Gestión de Cambios
└── gii          → NO EXISTE
```

| Dato | Valor |
|---|---|
| Sistemas registrados | 6: `COT`, `GCD`, `GPI`, `SEC`, `SGH`, `SOP` |
| Sistemas con accesos explícitos | 5 (**GCD no tiene ni una fila** en `sec_acceso_user`) |
| Esquema `gii` actual | 22 tablas, **23 MB**, en `db_intt_2026` |
| Dependencias del `gii` hacia `public` | **ninguna** (autocontenido) |

> **Hallazgo relevante:** `GCD` está registrado en `sec_sistema` pero sin accesos. Solo lo ven los
> administradores. Si GII se registra igual, los consultores **no lo verán**. Hay que sembrar accesos.

### 1.4 Tamaño real del grafo a incorporar

| Tabla | Filas |
|---|---|
| `gii.modulo` | 22 |
| `gii.proceso` | 134 |
| `gii.clase` | 1.455 |
| `gii.evento` | **10.966** (2.197 con escritura) |
| `gii.relacion` | 6.526 |
| `gii.evento_llamada` | 7.697 |
| `gii.escenario` | 162 |
| `gii.incidente` | 797 |
| `gii.impacto` | 258 |

23 MB y consultas por índice: no requiere nada especial. PostgreSQL lo maneja sin esfuerzo.

---

## 2. Hallazgos que condicionan el diseño

1. **El prototipo PHP no se migra, se reemplaza.** `C:\xampp\htdocs\SigespERPv3\impacto\` fue la
   validación funcional. En producción el consultor entra por `gestionsigesp`, no por Apache/XAMPP.

2. **`db_intt_2026` deja de ser la base operativa.** Pasa a ser **origen de extracción** (el ERP
   vive ahí). En runtime, GII **solo** consulta `db_gestionhoras_sigesp`. Sin joins entre bases.

3. **El checklist debe calcularse en el momento**, no almacenarse como verdad. El grafo cambia con
   cada release. Solo se **congela una copia** (`gii.impacto`) cuando el consultor guarda el
   checklist contra un ticket.

4. **GII tiene dos audiencias distintas:**
   - **Consultor**: consulta y ejecuta pruebas → 2 pantallas.
   - **Administrador del grafo**: cura relaciones e importa → 1 pantalla.
   Mezclarlas en un solo permiso obliga a dar admin a todos.

5. **La incidencia ya existe en el proyecto.** `sigespweb.tickets` tiene `mantis_issue_id`; GII no
   necesita su propio gestor de tickets: **se cuelga de Soporte**.

---

## 3. Tres propuestas

### Propuesta A — Módulo propio `GII` con esquema `gii` (recomendada)

Un módulo más, hermano de `GPI` y `GCD`.

```
gestionsigesp
├── backend/src/gii/            GiiModule (controller · service · schema · importer · dto)
├── frontend/src/app/gii/       GiiModule (consulta · incidencias · ficha · admin · métricas)
└── db_gestionhoras_sigesp
    └── gii                     grafo + operación
```

| Ventaja | Coste |
|---|---|
| Aislamiento total del grafo | Una carpeta más en backend y frontend |
| Permisos propios (`GII/impacto`, `GII/admin`...) | Registrar sistema + XML + accesos |
| Se puede desactivar sin tocar Soporte | Duplica el patrón de `schema.service` |
| Multi-objetivo futuro (SIGESP, gestionsigesp) | — |

### Propuesta B — Submódulo dentro de `Soporte`

GII como pestaña de `/soporte`.

| Ventaja | Coste |
|---|---|
| Menos archivos nuevos | Acopla el grafo al ciclo de vida de Soporte |
| Reutiliza permisos `SOP` | Un cambio en el grafo obliga a tocar Soporte |
| — | No se puede dar GII a un consultor sin darle Soporte |
| — | Difícil de medir y de desactivar |

### Propuesta C — Módulo `GII` leyendo `db_intt_2026`

| Ventaja | Coste |
|---|---|
| Cero migración de datos | **Viola la premisa**: no usa la BD del proyecto |
| — | Dos bases en runtime, dos respaldos, dos dueños |
| — | El ERP de un cliente queda acoplado al portal |

### Comparación

| Criterio | A | B | C |
|---|---|---|---|
| Usa la BD del proyecto | Sí | Sí | **No** |
| Aislamiento del grafo | Alto | Bajo | Medio |
| Permisos independientes | Sí | No | Sí |
| Esfuerzo inicial | Medio | Bajo | Bajo |
| Riesgo de acoplamiento | Bajo | **Alto** | **Alto** |
| Multi-objetivo | Sí | No | No |

---

## 4. Propuesta recomendada (A) en detalle

### 4.1 Principios

1. **GII es un módulo, no un parche.** Mismos patrones que `GPI`/`GCD`.
2. **Una sola base.** `gii` vive en `db_gestionhoras_sigesp`.
3. **El grafo es dato, no código.** Se importa; el código solo lo consulta.
4. **Checklist calculado + snapshot al guardar.**
5. **La incidencia es un ticket de Soporte**, con Mantis como origen.
6. **Permisos separados por rol**: consultar ≠ administrar.

### 4.2 Arquitectura

```
frontend /gii
   consulta · incidencias · ficha · admin · métricas
        │  JWT + PermisoGuard
        ▼
backend /api/v1/gii
   controller → service → SQL (DataSource)
        │                    │
        │                    └── gii.*  (schema en db_gestionhoras_sigesp)
        └── MantisClientService (solo lectura)
        └── sigespweb.tickets  (vínculo por mantis_issue_id)
```

### 4.3 Backend

```
backend/src/gii/
├── gii.module.ts                 importa MantisModule; declara controller + providers
├── gii.controller.ts             @Controller('gii') + @RequierePermiso(P('...'))
├── gii.service.ts                consultas del grafo y checklist (SQL crudo)
├── gii-schema.service.ts         DDL idempotente + seed sec_sistema
├── gii-importer.service.ts       carga CSV del extractor (transaccional)
├── dto/gii.dto.ts                validación con class-validator
└── (sin entities/)               igual que gcd: DataSource + SQL
```

**No hay que tocar `database.config.ts`** si se sigue el patrón de `GCD`.

### 4.4 Contrato de API

| Método | Ruta | Permiso | Función |
|---|---|---|---|
| GET | `/gii/modulos` | `impacto` | Módulos con conteo de procesos/eventos |
| GET | `/gii/procesos?modulo=` | `impacto` | Procesos documentados + clases sin doc |
| GET | `/gii/eventos?proceso=` | `impacto` | Eventos directos **y delegados** |
| POST | `/gii/checklist` | `impacto` | Módulos sugeridos (evento/proceso/clase/módulo) |
| GET | `/gii/relaciones` | `impacto` | Módulos + procesos relacionados |
| GET | `/gii/escenarios?modulo=` | `impacto` | Escenarios de regresión |
| GET | `/gii/incidencias` | `incidencias` | Tickets con estado del checklist |
| GET | `/gii/incidencias/:id/ficha` | `incidencias` | Ficha de impacto del ticket |
| POST | `/gii/incidencias/:id/impactos` | `incidencias` | Guardar checklist (snapshot) |
| PATCH | `/gii/impactos/:id` | `incidencias` | Probado / descartado + justificación |
| POST | `/gii/impactos/:id/ejecuciones` | `incidencias` | Evidencia de prueba |
| POST | `/gii/incidencias/sincronizar` | `admin` | Traer de Mantis y vincular tickets |
| POST | `/gii/importar` | `admin` | Cargar CSV del extractor |
| CRUD | `/gii/relaciones` | `admin` | Curaduría del grafo |
| GET | `/gii/metricas` | `metricas` | Cobertura, omisión, reincidencia |

### 4.5 Frontend

```
frontend/src/app/gii/
├── gii.module.ts
├── impacto/consulta-impacto.component.ts|html     3 selects + checklist + relaciones + procesos
├── incidencias/incidencias-list.component.ts|html tickets y % de avance
├── incidencias/ficha-impacto.component.ts|html    checklist del ticket + evidencia
├── admin/relaciones.component.ts|html             curaduría e importación
├── metricas/metricas.component.ts|html            cobertura y reincidencia
└── services/gii.service.ts                        HttpClient + environment.apiUrl
```

Rutas:

| Ruta | Pantalla | Página de permiso |
|---|---|---|
| `/gii` | redirige a `impacto` | — |
| `/gii/impacto` | consulta | `impacto` |
| `/gii/incidencias` | lista | `incidencias` |
| `/gii/incidencias/:id` | ficha | `incidencias` |
| `/gii/admin` | curaduría | `admin` |
| `/gii/metricas` | métricas | `metricas` |

Menú (`menu.config.ts`):

```ts
{
  sistema: 'GII',
  titulo: 'Gestión de Impacto',
  grupos: [
    { label: 'Procesos', items: [
      { label: 'Consulta de Impacto', route: '/gii/impacto' },
      { label: 'Incidencias', route: '/gii/incidencias' },
      { label: 'Métricas', route: '/gii/metricas' },
    ]},
    { label: 'Administración', items: [
      { label: 'Grafo y Relaciones', route: '/gii/admin' },
    ]},
  ],
}
```

### 4.6 Seguridad

- `sec_sistema`: `GII` / `Gestión de Impacto` / `/gii` (lo siembra el schema service, uuid fijo).
- `sec_arbol_gii.xml` con 4 páginas: `impacto`, `incidencias`, `admin`, `metricas`.
- **Accesos**: sin esto, solo el admin ve el módulo (le pasó a GCD). Hay que insertar
  `sec_acceso_user` para el grupo de consultores o dejarlo explícito en la pantalla de Permisos.

### 4.7 Datos: cómo entra el grafo

Dos mecanismos, complementarios:

| Mecanismo | Cuándo | Cómo |
|---|---|---|
| **DDL idempotente** | Cada arranque | `gii-schema.service.ts` crea esquema, tablas, índices y funciones |
| **Importador CSV** | Cada release del ERP | `POST /gii/importar` o `npm run gii:importar` |

El `pg_dump`/`pg_restore` sirve **solo como atajo para la primera demo**; no es el mecanismo oficial,
porque no es repetible ni versionable.

Cambios al esquema actual:

| Cambio | Motivo |
|---|---|
| Tabla `gii.objetivo` | Aislar SIGESP de otros sistemas analizados |
| `objetivo_codigo` en `modulo`, `proceso`, `evento`, `relacion` | Filtro por sistema analizado |
| `incidente.ticket_id` | Vínculo con `sigespweb.tickets` |
| `incidente.origen` (`mantis` \| `soporte`) | Trazabilidad |
| Índices en `evento(clase_codigo)`, `evento_llamada(destino_codigo)`, `proceso_clase(clase_codigo)` | Checklist en milisegundos |

### 4.8 Integración con Soporte y Mantis

```
Ticket en Soporte (ya existe)
   → mantis_issue_id
   → GII abre ficha con el módulo/proceso del ticket
   → genera checklist
   → consultor marca probado / descartado
   → se guarda gii.impacto (snapshot + evidencia)
   → cierre del ticket exige 0 pendientes
```

No se crea un gestor de tickets paralelo. GII **lee** Soporte y **escribe** su propio snapshot.

### 4.9 Ayuda y agente

- 4 entradas en `ayuda.json`: `GII/impacto`, `GII/incidencias`, `GII/admin`, `GII/metricas`.
- Opcional (fase 3): `agente/tools/gii.tools.ts` para preguntar "¿qué debo probar si cambio
  `procesarComprobante`?".

---

## 5. Plan por fases

| Fase | Alcance | DoD (criterio de terminado) | Esfuerzo |
|---|---|---|---|
| **0. Incorporación** | schema `gii` + sistema + permisos + módulo vacío que arranca | `GET /gii/modulos` responde; `/gii` se ve en el menú; el schema existe | 2–3 días |
| **1. Consulta** | lectura + pantalla de 3 selects + 3 paneles | Mismo resultado que el prototipo, sin Apache | 1 semana |
| **2. Incidencias** | Soporte + Mantis + ficha + snapshot + evidencia | Un ticket real genera y cierra su checklist | 1,5–2 semanas |
| **3. Admin y métricas** | importador, curaduría, tablero | Grafo actualizable por release sin SQL manual | 2 semanas |

**Total:** 4–6 semanas, 1 desarrollador full-stack + apoyo funcional.

---

## 6. Riesgos

| Riesgo | Mitigación |
|---|---|
| Grafo desactualizado | Importador versionado + botón en admin + fecha de última carga visible |
| Ruido en el checklist | `escribe` vs `lee`; reglas R1/R6; confianza de la relación |
| Solo el admin ve el módulo | Sembrar `sec_acceso_user`/`sec_acceso_grupo` en la fase 0 |
| Dos bases desincronizadas | `db_gestionhoras_sigesp` es la única dueña; `db_intt_2026` solo extrae |
| Mantis caído | GII opera con datos locales; la sincronización es batch |
| Cambios de esquema en producción | DDL idempotente, igual que GPI/GCD |

---

## 7. Decisiones tomadas

| Decisión | Respuesta |
|---|---|
| Alcance del grafo | **Dos objetivos**: `SIGESP-ERP-V3` (cargado) y `GESTIONSIGESP` (pendiente de extracción) |
| Incidencia canónica | **Ticket de Soporte**, con Mantis como origen (`incidente.ticket_id` + `incidente.origen`) |
| Esquema y permisos | **Autorizado**: `gii` creado en `db_gestionhoras_sigesp` y sistema `GII` registrado |

Implementado en la Fase 0. Ver `GII-FASE-0.md`.
La publicación en el VPS se hace por paquete SQL: ver `GII-DESPLIEGUE-VPS.md`.

---

## 8. Primer paso concreto (día 1)

Si se aprueba la propuesta A:

1. `backend/src/migrations/1970000000000-gii-schema.sql` — DDL canónico.
2. `backend/src/gii/gii-schema.service.ts` — replica el DDL + seed de `sec_sistema`.
3. `backend/src/gii/gii.module.ts` + `gii.controller.ts` con **un solo endpoint** `GET /gii/modulos`.
4. `backend/src/app.module.ts` — importar `GiiModule`.
5. `backend/permisos/xml/sec_arbol_gii.xml` — 4 páginas.
6. `frontend/src/app/gii/` mínimo + ruta + menú + `permisos.map.ts`.
7. `backend/ayuda/ayuda.json` — 4 entradas.
8. Arrancar y verificar: menú visible, endpoint respondiendo, schema creado.

Ese día ya se puede mostrar el módulo **dentro** de `gestionsigesp`, con su base, su permiso y su
menú. El grafo se carga después con el importador.
