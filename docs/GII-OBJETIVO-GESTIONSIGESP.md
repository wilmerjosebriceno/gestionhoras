# GII — Objetivo `GESTIONSIGESP`

**Fecha:** 2026-11-18
**Estado:** grafo extraído, cargado en `db_gestionhoras_sigesp` y visible en la aplicación.

---

## 1. Resultado

| Métrica | Valor |
|---|---|
| Módulos | 18 |
| Clases | 194 |
| Eventos (métodos) | 682 |
| Eventos con escritura | 172 |
| Tablas distintas | 85 |
| Relaciones | 964 |
| Llamadas resueltas | 321 |
| Procesos | 18 |
| Escenarios (Soporte) | 17 |
| Paquete SQL | 606 KB |

Se extraen **backend NestJS** y **frontend Angular** del propio proyecto.

---

## 2. Cómo se extrae

Script: `backend/scripts/gii/extraer-gestionsigesp.js`

```bash
npm run gii:extraer-gestionsigesp
# solo generar el paquete, sin cargar:
node scripts/gii/extraer-gestionsigesp.js --sin-cargar
```

### Técnica

1. **TypeScript Compiler API** para leer clases, métodos y decoradores con precisión.
2. **Catálogo real de tablas** (`information_schema`) para descartar CTE y alias.
3. **SQL crudo**: `FROM`, `JOIN`, `INSERT INTO`, `UPDATE`, `DELETE FROM`, `TRUNCATE`.
4. **TypeORM**:
   - `@Entity({ name, schema })` → tabla real.
   - `Repository<Entidad>` + `save/insert/update/delete/softDelete` → escritura.
   - `find/findOne/count/...` → lectura.
   - `manager.save(Entidad, ...)` → escritura.
5. **Llamadas**: `this.servicio.metodo()` resueltas por el tipo del constructor y
   `Clase.metodo()`.
6. **Endpoints**: `@Controller`, `@Get/Post/Put/Patch/Delete`.
7. **Angular**: `@Component` e `@Injectable`, rutas de pantalla y llamadas a servicios.

### Códigos

| Nodo | Formato | Ejemplo |
|---|---|---|
| Módulo | `GS-<MODULO>` | `GS-AUTH` |
| Clase | `GS-CLA-<MOD>-<Clase>` | `GS-CLA-AUTH-AUTHSERVICE` |
| Evento | `GS-EVT-<MOD>-<Clase>-<Metodo>` | `GS-EVT-AUTH-AUTHSERVICE-LOGIN` |
| Proceso | `GS-PROC-<MOD>-001` | `GS-PROC-AUTH-001` |
| Tabla | `GS-ART-TAB-<SCHEMA>_<TABLA>` | `GS-ART-TAB-PUBLIC_SEC_USER` |
| Endpoint | `GS-ART-EP-<VERBO>-<RUTA>` | `GS-ART-EP-GET-GII-MODULOS` |
| Pantalla | `GS-ART-PAN-<RUTA>` | `GS-ART-PAN-GII-IMPACTO` |

---

## 3. Salida y despliegue

Genera dos cosas:

```
backend/releases/gii-gestionsigesp-<fecha>/
├── 20_grafo.sql     (transaccional, idempotente por objetivo)
└── manifest.json    (conteos y checksum)
```

Y carga el grafo en `db_gestionhoras_sigesp` (`objetivo_codigo = 'GESTIONSIGESP'`).

En el VPS:

```bash
# 1. Esquema base (si no existe)
psql -f gii-release-.../10_schema.sql

# 2. Grafo del objetivo
psql -v ON_ERROR_STOP=1 -f gii-gestionsigesp-.../20_grafo.sql
```

El script elimina solo filas de `GESTIONSIGESP` y no toca el grafo del ERP.

---

## 4. Verificación

Caso **Autenticación → login** (`GS-EVT-AUTH-AUTHSERVICE-LOGIN`), que escribe `sec_user`:

| Vista | Resultado |
|---|---|
| Checklist | **3 módulos**: Autenticación, Grupos, Usuarios |
| Módulos relacionados | **6**: + Permisos, Cotizaciones, Agente IA |
| Procesos relacionados | 1 |
| Consola del navegador | sin errores |

El checklist coincide con los módulos que **escriben** `sec_user`; los que solo leen
aparecen en “Módulos relacionados”.

También se verificó que el objetivo del ERP sigue intacto:

```text
procesarComprobante → 20 módulos
```

---

## 5. Corrección importante en las funciones

`fn_checklist_evento`, `fn_checklist_clase` y el panel de relaciones reconstruían el
código del artefacto como `ART-TAB-<TABLA>`, formato exclusivo del ERP. Con tablas
como `gii.impacto` o `sigespweb.tickets` y artefactos `GS-ART-TAB-...`, el checklist
devolvía 0.

Ahora usan los enlaces materializados en **`gii.evento_artefacto`**, por lo que
funcionan para cualquier objetivo y convención de códigos. El ERP sigue devolviendo
los mismos 20 módulos.

---

## 6. Limitaciones

| Tema | Detalle |
|---|---|
| SQL dinámico | consultas construidas con variables no se detectan |
| Escenarios | 17 de Soporte; el resto de módulos sin evidencia propia (`GII-ESCENARIOS-GESTIONSIGESP.md`) |
| Angular | se registran pantallas y llamadas a servicios; no se generan eventos |
| Repositorios | se resuelven por `Repository<Entidad>`; `getRepository()` en línea no |
| Módulos `*.module.ts` | se omiten por ser infraestructura |

---

## 7. Uso en la aplicación

`Gestión de Impacto → Consulta de Impacto`

1. Objetivo: **gestionsigesp**
2. Módulo: **Autenticación**
3. Proceso: **Autenticación (gestionsigesp)**
4. Evento: **login · AuthService**
5. **Generar checklist**

Resultado: 3 módulos a probar, 6 relacionados y 1 proceso documentado.
