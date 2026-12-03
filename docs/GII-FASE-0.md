# GII en gestionsigesp — Fase 0 implementada

**Fecha:** 2026-11-18
**Estado:** módulo incorporado, esquema creado, grafo cargado y verificado.

---

## 1. Qué se hizo

| Componente | Resultado |
|---|---|
| Esquema `gii` en `db_gestionhoras_sigesp` | creado (23 tablas + 12 vistas + 5 funciones) |
| Objetivos | `SIGESP-ERP-V3` (con datos) y `GESTIONSIGESP` (pendiente de extracción) |
| Grafo importado | **61.174 filas**: 10.966 eventos, 6.526 relaciones, 7.697 llamadas, 797 incidencias... |
| Sistema en Seguridad | `GII` registrado en `public.sec_sistema` con ruta `/gii` |
| Backend | `backend/src/gii/` (`module`, `controller`, `service`, `schema`, `ddl`, `dto`) |
| Frontend | `frontend/src/app/gii/` (consulta, incidencias, admin, métricas) |
| Menú | bloque `GII` en `menu.config.ts` |
| Permisos | `sec_arbol_gii.xml` con 4 páginas |
| Ayuda | 4 entradas en `ayuda.json` |
| Icono | `GII` en el dashboard de módulos |

---

## 2. Archivos creados

### Backend

```
backend/
├── src/gii/
│   ├── gii.module.ts
│   ├── gii.controller.ts
│   ├── gii.service.ts
│   ├── gii-schema.service.ts
│   ├── gii-ddl.ts              (generado desde el .sql)
│   └── dto/gii.dto.ts
├── src/migrations/1970000000000-gii-schema.sql
├── scripts/gii/
│   ├── importar-grafo.js
│   └── generar-ddl.js
└── permisos/xml/sec_arbol_gii.xml
```

### Frontend

```
frontend/src/app/gii/
├── gii.module.ts
├── services/gii.service.ts
├── impacto/consulta-impacto.component.ts|html
├── incidencias/incidencias-list.component.ts
├── admin/relaciones.component.ts
└── metricas/metricas.component.ts
```

### Puntos de registro modificados

| Archivo | Cambio |
|---|---|
| `backend/src/app.module.ts` | importa `GiiModule` |
| `backend/ayuda/ayuda.json` | claves `GII/impacto`, `GII/incidencias`, `GII/admin`, `GII/metricas` |
| `frontend/src/app/app.module.ts` | ruta lazy `/gii` |
| `frontend/src/app/core/config/menu.config.ts` | menú `GII` |
| `frontend/src/app/core/config/permisos.map.ts` | 5 rutas `GII` |
| `frontend/src/app/modulos/modulos-dashboard.component.ts` | icono `GII` |

**No se tocó `database.config.ts`**: el módulo usa `DataSource` + SQL, igual que `GCD`.

---

## 3. Hallazgo crítico: codificación LATIN9

La base del proyecto usa **LATIN9** (`Spanish_Venezuela.1252`). El grafo contiene
caracteres tipográficos que no existen en esa codificación:

| Carácter | Ejemplo | Reemplazo |
|---|---|---|
| Guion largo | `—` | `-` |
| Comillas curvas | `“ ”` | `"` |
| Apóstrofo curvo | `’` | `'` |
| Flecha | `→` | `->` |
| Puntos suspensivos | `…` | `...` |
| Viñeta | `•` | `-` |

Por eso **`pg_dump`/`pg_restore` falla** al copiar el esquema `gii` desde `db_intt_2026`.
La solución implementada es el importador `scripts/gii/importar-grafo.js`, que:

1. Lee de la base de extracción.
2. Normaliza el texto a caracteres representables en LATIN9.
3. Inserta por lotes de 500 filas.
4. Ajusta las secuencias (`setval`).

---

## 4. Cómo se opera

### Importar el grafo (cada release del ERP)

```bash
cd backend
node scripts/gii/importar-grafo.js
```

Opciones:

```bash
node scripts/gii/importar-grafo.js --origen db_intt_2026 --destino db_gestionhoras_sigesp
```

### Cambiar el DDL

1. Editar `backend/src/migrations/1970000000000-gii-schema.sql`.
2. Regenerar la constante:

```bash
node scripts/gii/generar-ddl.js
```

3. Reiniciar el backend: `GiiSchemaService` aplica el DDL (idempotente).

### Verificar el esquema

```sql
select count(*) from gii.evento;              -- 10.966
select count(*) from gii.relacion;            -- 6.526
select * from gii.fn_checklist_evento(
  'EVT-SCG-ACCOUNTINGVOUCHERMODEL-PROCESARCOMPROBANTE', 2);
```

---

## 5. API disponible (Fase 0)

| Método | Ruta | Permiso | Devuelve |
|---|---|---|---|
| GET | `/api/v1/gii/objetivos` | `GII/impacto` | objetivos analizados |
| GET | `/api/v1/gii/resumen?objetivo=` | `GII/impacto` | indicadores del grafo |
| GET | `/api/v1/gii/modulos?objetivo=&texto=` | `GII/impacto` | módulos con procesos, eventos y escenarios |

Todas requieren JWT. El administrador (`adminuser = 1`) omite el permiso.

---

## 6. Verificación realizada

| Prueba | Resultado |
|---|---|
| `npm run build` (backend) | OK |
| `npm run build` (frontend) | OK, chunk `gii-module` generado |
| DDL aplicado en `db_gestionhoras_sigesp` | 2 objetivos, 35 objetos, 5 funciones, 12 vistas |
| Importación del grafo | 61.174 filas |
| `fn_checklist_evento('...procesarComprobante')` | devuelve módulos (SOC, SCG, CXP...) |
| Sistema `GII` en `sec_sistema` | 1 fila |

---

## 7. Pendiente (Fase 1) — COMPLETADA

Ver `GII-FASE-1.md`: endpoints de lectura, pantalla de 3 selects, paneles de relaciones y
procesos, escenarios, CSV e impresión ya están implementados y verificados.

Queda para fases posteriores:

1. Tickets de Soporte + Mantis y ficha de impacto (Fase 2).
2. Importador en administración y métricas (Fase 3).
3. Extracción del grafo de gestionsigesp (segundo objetivo).

**Nota de permisos:** `GII` quedó registrado, pero **sin accesos por usuario**. Solo lo ven los
administradores hasta que se asignen las 4 páginas en Seguridad → Permisos (o se inserten filas en
`sec_acceso_user`). Es el mismo estado en que quedó `GCD`.
