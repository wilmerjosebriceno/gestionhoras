# Manual de instalación — Cambios GII en gestionsigesp

**Versión:** 2026-11-18
**Alcance:** instalación y actualización del módulo **Gestión de Impacto Integrado (GII)**:
esquema `gii`, backend, frontend, grafo de los dos objetivos y escenarios de regresión.

> Este manual complementa `README_Instalacion_Debian.md` y
> `README_Instalacion_Completa.md`. Allí está la instalación base del sistema
> (Node, PostgreSQL, PM2, Nginx). Aquí solo se cubren los cambios de GII.

---

## 1. Qué se instala

| Componente | Contenido |
|---|---|
| Base de datos | esquema `gii` (23 tablas, 12 vistas, 5 funciones) |
| Backend | módulo NestJS `GiiModule` + endpoints `/api/v1/gii/*` |
| Frontend | módulo Angular `/gii` (consulta, incidencias, admin, métricas) |
| Seguridad | sistema `GII`, árbol de permisos y 4 páginas |
| Ayuda | 4 entradas en `ayuda.json` |
| Grafo ERP | objetivo `SIGESP-ERP-V3` (22 módulos, 10.966 eventos) |
| Grafo portal | objetivo `GESTIONSIGESP` (18 módulos, 682 eventos) |
| Escenarios | 162 del ERP + 17 de Soporte para gestionsigesp |

### Paquetes de datos

| Paquete | Contenido | Orden |
|---|---|---|
| `gii-release-<fecha>/` | `10_schema.sql`, `20_grafo.sql` (ERP), verificación y loader | 1 |
| `gii-gestionsigesp-<fecha>/` | `20_grafo.sql` (portal) | 2 |
| `gii-escenarios-gestionsigesp-<fecha>/` | `20_escenarios.sql` | 3 |

Los paquetes se generan en `backend/releases/` y **no se versionan**.

### 1.1 Instalación en 10 pasos

| # | Paso | Sección |
|---|---|---|
| 1 | Respaldar `gii` | 3.1 |
| 2 | Copiar código y `npm ci` | 4.1–4.2 |
| 3 | Transferir paquetes | 4.0 |
| 4 | Aplicar esquema `gii` | 4.4 |
| 5 | Cargar grafo ERP | 4.5 |
| 6 | Cargar grafo del portal | 4.6 |
| 7 | Cargar escenarios | 4.7 |
| 8 | Compilar/reiniciar backend | 4.8 |
| 9 | Compilar/publicar frontend | 4.9 |
| 10 | Permisos y verificación | 4.10–5 |

---

## 2. Requisitos

| Requisito | Detalle |
|---|---|
| Node.js | 20 o 22 LTS |
| PostgreSQL | 13 o superior |
| Codificación | `UTF8` o `LATIN9` (los paquetes ya vienen normalizados) |
| Usuario de BD | dueño del esquema `gii` o con `CREATE` en la base |
| Backend | puerto 3000 (o el de tu `.env`) |
| Frontend | Nginx sirviendo el build y proxy `/api/` al backend |
| Permisos de archivos | `www-data` para el build de Angular |
| Espacio | ~50 MB para paquetes y carga |

**No copies `node_modules` entre máquinas** (bcrypt y otros módulos son nativos).

---

## 3. Antes de tocar producción

### 3.1 Respaldo

```bash
mkdir -p /backup
pg_dump -h localhost -U postgres -d db_gestionhoras_sigesp \
        -n gii -Fc -f /backup/gii-$(date +%F-%H%M).dump
```

Si el esquema `gii` no existe todavía, el respaldo fallará; puedes omitirlo en la
primera instalación.

### 3.2 Verificar la base

```bash
psql -h localhost -U postgres -d db_gestionhoras_sigesp \
     -c "select current_database(), pg_encoding_to_char(encoding) from pg_database where datname=current_database();"
```

Debe ser `db_gestionhoras_sigesp` y `UTF8` o `LATIN9`.

---

## 4. Instalación paso a paso

Rutas de ejemplo: `/var/www/sigesp` (ajusta a la tuya).

### 4.0 Transferir los paquetes

El `rsync` del código excluye `releases/`, así que los paquetes se copian aparte:

```bash
scp -r backend/releases/gii-release-<fecha> \
       backend/releases/gii-gestionsigesp-<fecha> \
       backend/releases/gii-escenarios-gestionsigesp-<fecha> \
       usuario@vps:/var/www/sigesp/backend/releases/
```

O con `rsync`:

```bash
rsync -av backend/releases/gii-*/ usuario@vps:/var/www/sigesp/backend/releases/
```

Verifica que existan:

```bash
ls /var/www/sigesp/backend/releases/
```

### 4.1 Copiar el código

```bash
sudo rsync -av --exclude node_modules --exclude dist --exclude releases \
  backend/ /var/www/sigesp/backend/

sudo rsync -av --exclude node_modules --exclude dist \
  frontend/ /var/www/sigesp/frontend/

sudo chown -R $USER:$USER /var/www/sigesp
```

Archivos nuevos relevantes:

```
backend/src/gii/*
backend/src/migrations/1970000000000-gii-schema.sql
backend/permisos/xml/sec_arbol_gii.xml
backend/ayuda/ayuda.json
backend/scripts/gii/*
frontend/src/app/gii/*
frontend/src/app/core/config/menu.config.ts
frontend/src/app/core/config/permisos.map.ts
frontend/src/app/app.module.ts
```

### 4.2 Dependencias

```bash
cd /var/www/sigesp/backend
npm ci || npm install

cd /var/www/sigesp/frontend
npm ci || npm install
```

### 4.3 Variables de entorno

No hay variables nuevas obligatorias. Verifica en `backend/.env`:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=db_gestionhoras_sigesp
DB_USER=sigesp
DB_PASSWORD=***
NODE_ENV=production
```

Mantis se sigue usando desde `MANTIS_BASE_URL` y `MANTIS_API_TOKEN` para los tickets.

### 4.4 Aplicar el esquema `gii`

```bash
cd /var/www/sigesp/backend

psql -h localhost -U postgres -d db_gestionhoras_sigesp \
     -v ON_ERROR_STOP=1 \
     -f releases/gii-release-<fecha>/10_schema.sql
```

El DDL es idempotente. También lo aplica `GiiSchemaService` al arrancar, pero
hacerlo primero permite controlar errores de permisos.

> Si el usuario de la aplicación no es dueño de `gii`, ejecuta este paso con el
> dueño o concede `CREATE`/`USAGE` al usuario de la app.

### 4.5 Cargar el grafo del ERP (si aplica)

```bash
cd /var/www/sigesp/backend

psql -h localhost -U postgres -d db_gestionhoras_sigesp \
     -v ON_ERROR_STOP=1 \
     -f releases/gii-release-<fecha>/20_grafo.sql
```

Ejecuta además la verificación del paquete:

```bash
bash releases/gii-release-<fecha>/cargar-grafo.sh
# o:
psql ... -f releases/gii-release-<fecha>/90_verificar.sql
```

### 4.6 Cargar el grafo del portal

```bash
psql -h localhost -U postgres -d db_gestionhoras_sigesp \
     -v ON_ERROR_STOP=1 \
     -f releases/gii-gestionsigesp-<fecha>/20_grafo.sql
```

Solo reemplaza las filas de `GESTIONSIGESP`; no toca el ERP.

### 4.7 Cargar escenarios de Soporte

```bash
psql -h localhost -U postgres -d db_gestionhoras_sigesp \
     -v ON_ERROR_STOP=1 \
     -f releases/gii-escenarios-gestionsigesp-<fecha>/20_escenarios.sql
```

Debe ejecutarse **después** del grafo del portal (la funcionalidad referencia
`GS-SOPORTE`).

### 4.8 Compilar y reiniciar el backend

```bash
cd /var/www/sigesp/backend
npm run build

# PM2
pm2 restart sigesp-api --update-env
# o si aún no existe:
pm2 start dist/main.js --name sigesp-api
pm2 save

# systemd
# sudo systemctl restart sigesp-api
```

Verifica:

```bash
curl http://localhost:3000/api/docs
pm2 logs sigesp-api --lines 20
```

Debe aparecer `Esquema gii verificado`.

### 4.9 Compilar y publicar el frontend

```bash
cd /var/www/sigesp/frontend
npm run build
ls dist/frontend/browser/index.html

sudo chown -R www-data:www-data dist/frontend
sudo chmod -R 755 dist/frontend
sudo systemctl reload nginx
```

No hay cambios en Nginx: el `try_files ... /index.html` ya cubre la ruta `/gii`.
El proxy `/api/` debe apuntar al backend (puerto 3000).

### 4.10 Permisos de usuario

El sistema `GII` y sus 4 páginas se registran con el DDL:

| Página | Para quién |
|---|---|
| `impacto` | consultores |
| `incidencias` | consultores |
| `admin` | administrador del grafo |
| `metricas` | gerencia / calidad |

El administrador (`adminuser = 1`) ve todo. Para los demás:

**Seguridad → Permisos → usuario → GII → marcar páginas.**

Alternativa SQL (opcional):

```sql
INSERT INTO public.sec_acceso_user
  (id_acceso, id_sistema, id_user, sistema_code, pagina, eaccess, eselect)
SELECT gen_random_uuid(), s.id_sistema, u.id_user, 'GII', p.pagina, 1, 1
  FROM public.sec_user u
  CROSS JOIN public.sec_sistema s
  CROSS JOIN (VALUES ('impacto'), ('incidencias')) p(pagina)
 WHERE u.logins = 'consultor'
   AND s.sistema = 'GII'
   AND NOT EXISTS (
     SELECT 1 FROM public.sec_acceso_user a
      WHERE a.id_user = u.id_user
        AND a.sistema_code = 'GII'
        AND a.pagina = p.pagina);
```

Ajusta el login y las páginas. Para probar antes de asignar, usa un administrador.

---

## 5. Verificación

### 5.1 Base de datos

```sql
select objetivo_codigo, count(*) from gii.modulo group by 1 order by 1;

select
  count(*) filter (where objetivo_codigo='SIGESP-ERP-V3') as erp_eventos,
  count(*) filter (where objetivo_codigo='GESTIONSIGESP') as gs_eventos
from gii.evento;

select count(*) filter (where codigo like 'GS-ESC-%') as escenarios_gs,
       count(*) as escenarios_total
from gii.escenario;

select count(*) from gii.escenario_cobertura
 where nodo_tipo='modulo' and nodo_codigo='GS-SOPORTE';
```

Esperado:

| Consulta | Valor |
|---|---|
| Módulos ERP / portal | 22 / 18 |
| Eventos ERP / portal | 10.966 / 682 |
| Escenarios GS / total | 17 / 179 |
| Cobertura `GS-SOPORTE` | 17 |

### 5.2 API

Con un token de administrador:

```bash
curl -H "Authorization: Bearer $TOKEN" \
  http://localhost:3000/api/v1/gii/objetivos

curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:3000/api/v1/gii/resumen?objetivo=GESTIONSIGESP"
```

Debe devolver los dos objetivos y `modulos: 18, eventos: 682`.

Checklist de prueba:

```bash
curl -X POST http://localhost:3000/api/v1/gii/checklist \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"evento":"GS-EVT-AUTH-AUTHSERVICE-LOGIN","profundidad":2}'
```

Esperado: 3 módulos (`GS-AUTH`, `GS-GRUPOS`, `GS-USUARIOS`).

### 5.3 Interfaz

1. Iniciar sesión como administrador.
2. Ver la tarjeta **Gestión de Impacto** en el dashboard.
3. Entrar a **Consulta de Impacto**.
4. Objetivo `SIGESP ERP v3` → `SCG` → `Comprobantes contables` → `procesarComprobante`.
5. Generar: debe devolver **20 módulos**.
6. Cambiar a `gestionsigesp` → `Autenticación` → `login` → Generar: **3 módulos**.
7. **Incidencias**, **Grafo y Relaciones** y **Métricas** deben cargar sin errores.

---

## 6. Actualización desde una versión anterior

1. Respaldar `gii` (sección 3.1).
2. Copiar el código nuevo (4.1) y ejecutar `npm ci`.
3. Aplicar `10_schema.sql` (idempotente).
4. Recargar los paquetes de grafo/escenarios que correspondan.
5. `npm run build` del backend y reiniciar.
6. `npm run build` del frontend y recargar Nginx.
7. Verificar la sección 5.

Los paquetes son idempotentes: reemplazan el objetivo correspondiente y conservan
incidencias, impactos y ejecuciones.

---

## 7. Reversión

### 7.1 Base de datos

```bash
pg_restore -h localhost -U postgres -d db_gestionhoras_sigesp \
  --clean --no-owner --no-privileges /backup/gii-<fecha>.dump
```

> `--clean` elimina los objetos actuales del esquema `gii` antes de restaurar.
> Úsalo solo si el respaldo es del esquema completo.

### 7.2 Código

Vuelve al commit o artefacto anterior, reconstruye y reinicia:

```bash
git checkout <commit-anterior>
cd backend && npm ci && npm run build && pm2 restart sigesp-api
cd ../frontend && npm ci && npm run build && sudo systemctl reload nginx
```

### 7.3 Desactivar GII sin borrar datos

Quita `GiiModule` de `backend/src/app.module.ts`, la ruta `gii` de
`frontend/src/app/app.module.ts` y reconstruye. El esquema y los datos permanecen.

---

## 8. Rutina por release del ERP/portal

| Cuándo | Acción |
|---|---|
| Cambia el ERP | `npm run gii:extraer` y `npm run gii:empaquetar` |
| Cambia gestionsigesp | `npm run gii:extraer-gestionsigesp` |
| Cambian tickets/Mantis | `npm run gii:escenarios-gestionsigesp` |
| Publicar | respaldar, cargar paquetes, reiniciar, verificar |

Estos comandos se ejecutan en la **estación de extracción**, no en el VPS.

---

## 9. Problemas frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| `GII` no aparece en el menú | sin permisos o frontend viejo | reconstruir frontend; asignar páginas |
| `/gii` da 404 al recargar | falta SPA fallback | `try_files $uri $uri/ /index.html` |
| `/api/v1/gii/...` da 404 | backend viejo o proxy mal | reiniciar backend; revisar `location /api/` |
| 403 en GII | usuario sin permiso | asignar páginas en Seguridad |
| `relation "gii.objetivo" does not exist` | esquema no aplicado | ejecutar `10_schema.sql` |
| `permission denied for schema gii` | usuario sin privilegios | dueño o `GRANT CREATE/USAGE` |
| `COPY` falla / `no existe la relación` | paquete viejo o `search_path` | usar el paquete actual (califica `gii.*`) |
| `Codificación ... no soportada` | base en otra codificación | recrear en UTF8/LATIN9 |
| 413 al importar CSV | límite de body | backend actual (5 MB) y reconstruido |
| Datos desaparecen al recargar | 304 cacheado | backend actual (`no-store`), limpiar caché del proxy |
| `bcrypt` no carga | `node_modules` copiados | `npm ci` en el servidor |
| PM2 no encuentra `permisos/xml` | `cwd` incorrecto | `pm2 delete` y `pm2 start` desde `backend/` |
| `escenario_origen_check` | backend viejo | reconstruir/ejecutar DDL actual |
| `nest build` borró el paquete | estaba en `dist/` | los paquetes viven en `releases/` |

---

## 10. Qué no hacer

- No copiar `node_modules` entre sistemas operativos.
- No usar `importar-grafo.js` en el VPS: es solo para desarrollo con ambas bases.
- No copiar la base con `pg_dump`/`pg_restore` entre codificaciones distintas;
  usar los paquetes SQL.
- No versionar `.env`, `releases/` ni respaldos.
- No ejecutar `pg_restore --clean` sin respaldo verificado.
- No asignar `admin` a todos los consultores para “resolver” permisos.

---

## 11. Archivos de referencia

| Documento | Uso |
|---|---|
| `docs/GII-DESPLIEGUE-VPS.md` | paquete, transferencia y carga |
| `docs/GII-OBJETIVO-GESTIONSIGESP.md` | extracción del portal |
| `docs/GII-ESCENARIOS-GESTIONSIGESP.md` | escenarios de Soporte/Mantis |
| `docs/GII-FASE-0.md` … `GII-FASE-3.md` | detalle funcional por fase |
| `docs/GII-INCORPORACION.md` | decisiones de arquitectura |
| `README_Instalacion_Debian.md` | instalación base en Debian |
| `README_Instalacion_Completa.md` | instalación base Windows/Debian |
