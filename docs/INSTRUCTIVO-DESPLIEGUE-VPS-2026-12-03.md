# Instructivo de despliegue en VPS — cambios del 2026-12-03

**Sistema:** Gestión de Horas SIGESP (NestJS + Angular + PostgreSQL)
**Alcance:** correos BCC, ZIP de adjuntos en reportes, modelo PDF/Excel de horas,
monitor `online = 1` / `visit = 0` y, si aplica, GII/GCD/GPI.
**Ruta base de ejemplo:** `/var/www/html/apisigesp`
**Ruta histórica del README:** `/var/www/sigesp`

> **Importante:** ajusta `APP_DIR` a la ruta real de tu VPS. En este proyecto el
> `.env` de producción apunta a `/var/www/html/apisigesp/backend/...`; el README
> antiguo usa `/var/www/sigesp`. Usa **una sola** ruta y no mezcles archivos.

---

## 0. Resumen de lo que se despliega

| Cambio | Backend | Frontend | Base de datos |
|---|---|---|---|
| Correos BCC (`sgh.email`) | módulo `sgh/emails`, integración Cotizaciones/Soporte | `/sgh/emails`, tarjeta en Cotizaciones | migración `198` |
| ZIP de adjuntos en reportes | endpoints ZIP consolidado y por actividad | columna Adjuntos, botones ZIP, columna `Adj.` en PDF | usa `sgh_activity_attachment` (`187`) |
| Modelo PDF/Excel de horas | `reporte-modelo.service`, `exceljs` | botón **Exportar modelo (PDF/Excel)** | ninguna |
| Monitor `online=1`, `visit=0` | `monitor-horas.service` (`processSummary`) | ninguna | ninguna |
| GII (si aún no está) | `gii/*` | `gii/*` | bundle GII (esquema + grafos + escenarios) |
| GCD (si aplica) | `gcd/*` | `gcd/*` | `196` |
| GPI (si aplica) | `gpi/*` | `gpi/*` | `193`/`194` |

Los cambios de hoy **no eliminan datos** ni requieren recrear la base.

### 0.1 Si el VPS es nuevo

Este instructivo es para **actualizar** una instalación existente. Si el VPS
está desde cero, sigue primero `README_Instalacion_Debian.md` para instalar
Node.js 20/22, PostgreSQL 12+, Nginx, PM2/systemd, crear la base
`db_gestionhoras_sigesp` y aplicar la carga inicial
(`migracion_seguridad_v2.sql`). Después vuelve a este documento.

### 0.2 Autenticación de PostgreSQL

Los comandos usan `sudo -u postgres psql ...`. Si tu PostgreSQL usa
autenticación **peer** por socket, omite `-h` y `-p`. Si usa contraseña,
exporta antes:

```bash
export PGPASSWORD='TU_CLAVE'
```

Ajusta siempre `DB_USER` si el dueño de la base no es `postgres`.

---

## 1. Antes de tocar producción

### 1.1 Ventana y respaldo

```bash
export APP_DIR=/var/www/html/apisigesp
export DB_NAME=db_gestionhoras_sigesp
export DB_USER=postgres
export DB_HOST=127.0.0.1
export DB_PORT=5432
export BACKUP_DIR=/var/backups/sigesp/$(date +%Y%m%d-%H%M)

sudo mkdir -p "$BACKUP_DIR"

# Base de datos completa
sudo -u postgres pg_dump -h "$DB_HOST" -p "$DB_PORT" -Fc \
  -d "$DB_NAME" -f "$BACKUP_DIR/db.dump"

# Adjuntos, logos y firmas
sudo tar -czf "$BACKUP_DIR/storage.tgz" -C "$APP_DIR/backend" storage

# Builds actuales (para rollback rápido)
sudo cp -a "$APP_DIR/backend/dist" "$BACKUP_DIR/backend-dist" 2>/dev/null || true
sudo cp -a "$APP_DIR/frontend/dist" "$BACKUP_DIR/frontend-dist" 2>/dev/null || true

# Si GII ya existe, respaldar su esquema
sudo -u postgres pg_dump -h "$DB_HOST" -p "$DB_PORT" -Fc \
  -n gii -d "$DB_NAME" -f "$BACKUP_DIR/gii.dump" 2>/dev/null || true
```

### 1.2 Confirmar variables del VPS

```bash
cd "$APP_DIR/backend"
grep -E '^(DB_|PORT|NODE_ENV|SGH_ACTIVIDADES_STORAGE_ROOT|TICKETS_STORAGE_ROOT|MAIL_|CORS_ORIGIN)' .env
```

No copies el `.env` local: el del VPS es la fuente de verdad. El `.env` local
tiene `DB_PORT=5432` y una contraseña distinta; no lo sobrescribas.

### 1.3 Estado actual de la base

```bash
sudo -u postgres psql -h "$DB_HOST" -p "$DB_PORT" -d "$DB_NAME" -c "
select
  to_regclass('public.sgh_activity_attachment') as adjuntos,
  to_regclass('sgh.email')                      as sgh_email,
  to_regclass('gii.modulo')                     as gii,
  to_regclass('gcd.cambio')                     as gcd,
  to_regclass('gpi.proyecto')                   as gpi;
"
```

- `sgh_email` en `NULL` → aplica `198` (obligatorio hoy).
- `adjuntos` en `NULL` → aplica `187` (necesario para los ZIP).
- `gii`/`gcd`/`gpi` en `NULL` → aplícalos solo si usas esos módulos.

---

## 2. Transferir el código

### Opción A — Git (recomendada si el VPS tiene el repositorio)

En tu equipo: commit y push de los cambios. En el VPS:

```bash
cd "$APP_DIR"
git status                 # debe estar limpio o hacer stash
git pull
```

> No hagas `git pull` si el VPS tiene cambios locales sin commitear.

### Opción B — rsync/scp (si no usas Git en el VPS)

Desde tu equipo (WSL, Git Bash o Linux). **No copies** `node_modules`, `dist`,
`.env`, `storage`, `releases` ni `.angular`:

```bash
export APP_DIR=/var/www/html/apisigesp
export VPS=usuario@tu-servidor

rsync -av --delete \
  --exclude node_modules --exclude dist --exclude .env \
  --exclude storage --exclude releases \
  backend/ "$VPS:$APP_DIR/backend/"

rsync -av --delete \
  --exclude node_modules --exclude dist --exclude .angular \
  frontend/ "$VPS:$APP_DIR/frontend/"
```

Si no tienes `rsync`, usa WinSCP o `scp` y sube las carpetas completas
`backend/` y `frontend/`, excluyendo las mismas rutas.

### Opción C — paquete tar

Desde la raíz del proyecto (WSL/Git Bash):

```bash
tar -czf deploy-20261203.tar.gz \
  --exclude='*/node_modules' --exclude='*/dist' --exclude='*/.angular' \
  --exclude='*/.env' --exclude='*/storage' --exclude='*/releases' \
  backend frontend
```

```bash
scp deploy-20261203.tar.gz usuario@vps:/tmp/
```

En el VPS:

```bash
cd "$APP_DIR"
sudo tar -xzf /tmp/deploy-20261203.tar.gz
sudo chown -R $USER:$USER "$APP_DIR"
```

> Copia el árbol completo, no solo los archivos cambiados: hay imports nuevos
> (`reporte-modelo.service.ts`, `sgh/emails/*`, etc.).

---

## 3. Backend: dependencias, build y variables

### 3.1 Instalar y compilar

```bash
cd "$APP_DIR/backend"
npm ci || npm install # instala exceljs y el resto del lockfile
npm run build         # nest build + postbuild (ayuda y permisos)
```

> Si `npm ci` falla por dependencias opcionales de plataforma (Windows → Linux),
> usa `npm install`. No mezcles `node_modules` copiados desde Windows.

Verifica:

```bash
ls dist/main.js
ls dist/sgh/reporte-modelo.service.js
ls dist/ayuda/ayuda.json
ls dist/permisos/xml/sec_arbol_sgh.xml
```

Si `npm ci` falla por versión de Node, usa Node 20 o 22 LTS y reintenta.

### 3.2 Variables de entorno

El `.env` del VPS debe tener, como mínimo:

```env
NODE_ENV=production
PORT=3000

DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=db_gestionhoras_sigesp
DB_USER=...
DB_PASSWORD=...

JWT_SECRET=...
JWT_REFRESH_SECRET=...
CORS_ORIGIN=https://tu-dominio.com

# Adjuntos de actividades (debe existir y coincidir con APP_DIR)
SGH_ACTIVIDADES_STORAGE_ROOT=/var/www/html/apisigesp/backend/storage/actividades
TICKETS_STORAGE_ROOT=/var/www/html/apisigesp/backend/storage

# Correo (BCC de Cotizaciones y Soporte)
MAIL_HOST=...
MAIL_PORT=587
MAIL_SECURE=false
MAIL_USER=...
MAIL_PASS=...
MAIL_FROM=...
MAIL_FROM_NAME=...
```

No hay variables nuevas obligatorias por BCC: se reutilizan las `MAIL_*`.
`exceljs` no requiere variables.

### 3.3 Permisos de almacenamiento

Usa el mismo usuario que ejecuta el backend (PM2 o systemd):

```bash
sudo mkdir -p "$APP_DIR/backend/storage/actividades"
sudo chown -R www-data:www-data "$APP_DIR/backend/storage"
sudo chmod -R 775 "$APP_DIR/backend/storage"
```

Si PM2 corre con tu usuario, cambia `www-data` por ese usuario. Verifica:

```bash
pm2 info sigesp-api | grep -E 'username|status|script'
# o:
sudo systemctl show sigesp-api -p User
```

Si migras desde otro servidor, copia el árbol de adjuntos conservando la
estructura `{yyyy}/{numdoc}/archivo`:

```bash
rsync -av origen:/ruta/storage/actividades/ "$APP_DIR/backend/storage/actividades/"
```

---

## 4. Base de datos: migraciones y paquetes

### 4.1 Migración obligatoria de hoy — `sgh.email`

```bash
cd "$APP_DIR/backend"

sudo -u postgres psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" \
  -d "$DB_NAME" -v ON_ERROR_STOP=1 \
  -f src/migrations/1980000000000-sgh-email.sql
```

Verifica:

```bash
sudo -u postgres psql -h "$DB_HOST" -p "$DB_PORT" -d "$DB_NAME" -c "
select column_name, data_type
from information_schema.columns
where table_schema='sgh' and table_name='email'
order by ordinal_position;

select indexname from pg_indexes
where schemaname='sgh' and tablename='email';
"
```

Debe tener 8 columnas (incluida `celular`) y el índice único `ux_sgh_email_email`.

> El backend también crea/verifica `sgh.email` al arrancar
> (`SghEmailSchemaService`). Si el usuario de la app no tiene `CREATE` en la
> base, aplica la migración como dueño/superusuario.

### 4.2 Adjuntos — solo si falta la tabla

```bash
sudo -u postgres psql -h "$DB_HOST" -p "$DB_PORT" -d "$DB_NAME" \
  -v ON_ERROR_STOP=1 \
  -f src/migrations/1870000000000-sgh-activity-attachment.sql
```

Solo si `to_regclass('public.sgh_activity_attachment')` es `NULL`.

### 4.3 GCD / GPI — solo si usas esos módulos

```bash
# GCD
psql ... -f src/migrations/1960000000000-gcd-schema.sql

# GPI (si aún no está)
psql ... -f src/migrations/1930000000000-gpi-schema.sql
psql ... -f src/migrations/1940000000000-gpi-baseline.sql
```

No los ejecutes si los módulos ya están desplegados y las tablas existen; los
scripts son idempotentes, pero no son necesarios para los cambios de hoy.

### 4.4 GII — solo si aún no está cargado

El paquete está en `backend/releases/gii-paquetes-20261120.tar.gz`:

```
SHA256 esperado:
29593985183d22710b5e1541c1b1e3a70cc3176e6377e4cda1c3344332d434e6
```

Transfiérelo aparte (el rsync excluye `releases/`):

```bash
scp backend/releases/gii-paquetes-20261120.tar.gz usuario@vps:/tmp/
```

En el VPS:

```bash
cd "$APP_DIR/backend/releases"
sha256sum /tmp/gii-paquetes-20261120.tar.gz
tar -xzf /tmp/gii-paquetes-20261120.tar.gz
```

Carga en este orden exacto:

```bash
export PGHOST=127.0.0.1
export PGPORT=5432
export PGDATABASE=db_gestionhoras_sigesp
export PGUSER=postgres
export PGPASSWORD='***'

cd "$APP_DIR/backend"

# 1) Esquema gii + grafo ERP + verificación
bash releases/gii-release-20261118152930/cargar-grafo.sh

# 2) Grafo del portal GESTIONSIGESP
psql -v ON_ERROR_STOP=1 \
  -f releases/gii-gestionsigesp-20261118160645/20_grafo.sql

# 3) Escenarios de Soporte (después del grafo del portal)
psql -v ON_ERROR_STOP=1 \
  -f releases/gii-escenarios-gestionsigesp-20261118162434/20_escenarios.sql
```

> El orden es obligatorio: esquema → grafo ERP → grafo GS → escenarios.
> Si cargas escenarios antes del grafo GS aparece el error
> `funcionalidad_modulo_codigo_fkey`.

Verificación rápida:

```sql
select count(*) from gii.modulo;
select count(*) from gii.evento;
select count(*) from gii.relacion;
select count(*) from gii.escenario;
```

El detalle completo está en `docs/GII-MANUAL-INSTALACION.md`.

### 4.5 Nota sobre el monitor

El cambio de `online = 1` y `visit = 0` es **solo código**. No actualiza los
registros históricos. Los 66 detalles históricos con `online = 0` quedan así
por decisión de alcance.

---

## 5. Reiniciar el backend

### PM2

```bash
cd "$APP_DIR/backend"
pm2 restart sigesp-api --update-env
pm2 save
pm2 logs sigesp-api --lines 80
```

### systemd

```bash
sudo systemctl restart sigesp-api
sudo journalctl -u sigesp-api -n 80 --no-pager
```

Busca en el log:

```
Esquema sgh.email verificado
Esquema gii verificado          # si aplica
Nest application successfully started
SIGESP API running on http://localhost:3000/api/v1
```

Prueba de salud:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/api/docs
```

---

## 6. Frontend: build y publicación

```bash
cd "$APP_DIR/frontend"
npm ci || npm install
npm run build

ls dist/frontend/browser/index.html
```

Publica según cómo sirva Nginx:

**Si Nginx apunta directo a `dist`:**

```bash
sudo chown -R www-data:www-data dist/frontend
sudo chmod -R 755 dist/frontend
sudo nginx -t
sudo systemctl reload nginx
```

**Si Nginx sirve una carpeta copiada:**

```bash
sudo rsync -a --delete dist/frontend/browser/ /var/www/sigesp/frontend/
sudo chown -R www-data:www-data /var/www/sigesp/frontend
sudo nginx -t
sudo systemctl reload nginx
```

### 6.1 Nginx recomendado

```nginx
server {
    listen 80;
    server_name tu-dominio.com;

    root /var/www/html/apisigesp/frontend/dist/frontend/browser;
    index index.html;

    # Adjuntos: hasta 10 archivos de 5 MB
    client_max_body_size 60m;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Reportes grandes, ZIP y Excel
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
        proxy_buffering off;
    }
}
```

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Si usas HTTPS:

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d tu-dominio.com
```

---

## 7. Verificación funcional

### 7.1 Acceso

- Abre `https://tu-dominio.com`.
- Inicia sesión.
- Verifica que carguen **SGH**, **COT** y, si aplica, **GII**.

### 7.2 Correos BCC

1. Ve a **SGH → Catálogos → Correos de copia** (`/sgh/emails`).
2. Agrega un correo de prueba con Cotizaciones y/o Soporte.
3. Verifica que aparezca en **Cotizaciones** (tarjeta de copias ocultas).
4. Envía una cotización de prueba a una dirección controlada y confirma el BCC.
5. Desactiva el correo de prueba al terminar.

### 7.3 Reportes y adjuntos

En **SGH → Reportes**:

- Genera un reporte con un período que tenga actividades.
- Confirma la columna **Adjuntos** y el botón `ZIP` por fila.
- Descarga el **ZIP consolidado**.
- Exporta el **PDF** y verifica la columna **Adj.**.
- Abre **Exportar modelo (PDF/Excel)**:
  - Tarifa interna `6`, consultoría `30`.
  - Excel: hojas **Resumen por Nota**, **Consultoria \<Mes\>** y **Detalle Original** (si hay Scrin).
  - PDF: resumen con indicadores y total general.

Si el ZIP responde **404**, revisa que los archivos físicos existan en
`SGH_ACTIVIDADES_STORAGE_ROOT` y que el backend tenga permisos de lectura.

### 7.4 Monitor de Horas

1. Ve a **SGH → Monitor de Horas**.
2. Asigna un proyecto SGH a un resumen pendiente.
3. Procesa el resumen.
4. Verifica en base:

```sql
SELECT a.id_activity, a.numdoc, a.visit, dt.online
FROM sgh_activity a
JOIN sgh_dt_activity dt ON dt.id_activity = a.id_activity
JOIN sgh_scrin_summary s ON s.id_activity = a.id_activity
ORDER BY a.id_activity DESC
LIMIT 5;
```

Esperado en las nuevas: `visit = 0` y `online = 1`.

### 7.5 BCC y correo

Si no se envían correos, revisa `MAIL_*` y los logs. Si el SMTP no está
configurado, Soporte registra el intento en el log y Cotizaciones falla al
enviar; el catálogo BCC no es la causa.

### 7.6 GII (si aplica)

- Abre `/gii`.
- Revisa los indicadores y el grafo.
- Si no aparece el módulo, asigna los permisos `GII` en Seguridad.

---

## 8. Permisos de usuario

1. **Seguridad → Permisos**.
2. Asigna **SGH → Correos de copia** (`SGH/emails`) a quienes administrarán el
   catálogo.
3. Si aplica, asigna las páginas de **GII** (`impacto`, `incidencias`, `admin`,
   `metricas`).
4. Cierra sesión y vuelve a entrar para refrescar el menú/permisos.

El usuario administrador no necesita permisos explícitos.

---

## 9. Rollback

### 9.1 Base de datos

La forma segura es restaurar el respaldo en una base nueva y cambiar `DB_NAME`,
o restaurar sobre la actual con precaución:

```bash
sudo -u postgres pg_restore -c -h "$DB_HOST" -p "$DB_PORT" \
  -d "$DB_NAME" "$BACKUP_DIR/db.dump"
```

La tabla `sgh.email` es aditiva: si haces rollback de código, puede quedarse sin
afectar al sistema.

### 9.2 Backend

```bash
cd "$APP_DIR/backend"
# restaurar el dist anterior
sudo rm -rf dist
sudo cp -a "$BACKUP_DIR/backend-dist" dist
pm2 restart sigesp-api --update-env
# o: sudo systemctl restart sigesp-api
```

Si usas Git: `git checkout <commit-anterior>` y reconstruir.

### 9.3 Frontend

```bash
cd "$APP_DIR/frontend"
sudo rm -rf dist
sudo cp -a "$BACKUP_DIR/frontend-dist" dist
sudo systemctl reload nginx
```

### 9.4 GII

Si el esquema `gii` es nuevo y quieres deshacerlo:

```bash
sudo -u postgres psql -d "$DB_NAME" -c "DROP SCHEMA IF EXISTS gii CASCADE;"
```

Si ya existía, restaura `"$BACKUP_DIR/gii.dump"`.

---

## 10. Problemas frecuentes

| Síntoma | Causa / solución |
|---|---|
| `ECONNREFUSED` a PostgreSQL | `DB_PORT`/`DB_PASSWORD` del `.env`; PostgreSQL activo y `pg_hba.conf`. |
| `/api` da 404 | Falta `location /api/` o el proxy apunta a otro puerto. |
| Rutas `/sgh/...` dan 404 al refrescar | Falta `try_files $uri $uri/ /index.html;`. |
| 502 Bad Gateway | Backend caído; revisa `pm2 status`/`systemctl status`. |
| 413 al subir adjuntos | Falta `client_max_body_size 60m;` en Nginx. |
| ZIP de adjuntos 404 | Archivos no existen en `SGH_ACTIVIDADES_STORAGE_ROOT` o permisos. |
| `/sgh/emails` da 403 | Falta permiso `SGH/emails`; el admin entra por bypass. |
| `sgh.email` no existe | No se aplicó `198` o el usuario no tiene `CREATE`; revisa el log. |
| `Cannot find module 'exceljs'` | No se ejecutó `npm ci` o no se reinició el backend. |
| `/sgh/clientes` da 500 | Falta `sgh_client.telegram_chat_id`/`telegram_grupo` en esa base. Ver anexo. |
| Error `funcionalidad_modulo_codigo_fkey` en GII | Cargaste escenarios antes del grafo GS; respeta el orden. |
| Reporte modelo sin “Detalle Original” | No hay segmentos de Scrin en el período; es el comportamiento esperado. |

---

## 11. Anexos

### 11.1 Archivos principales de los cambios de hoy

```
backend/
├── src/sgh/emails/                         # catálogo BCC
├── src/migrations/1980000000000-sgh-email.sql
├── src/sgh/actividades.controller.ts       # ZIP consolidado + modelo
├── src/sgh/actividades.service.ts          # idUser en el reporte
├── src/sgh/activity-attachments.service.ts # ZIP por actividad
├── src/sgh/pdf-reports.service.ts          # Adj. + PDF modelo
├── src/sgh/reporte-modelo.service.ts       # Excel/PDF modelo
├── src/sgh/reporte-modelo.types.ts
├── src/sgh/monitor-horas.service.ts        # online=1, visit=0
├── src/sgh/sgh.module.ts
├── src/config/database.config.ts           # entidad SghEmail
├── src/cotizaciones/*                      # BCC + tarjeta
├── src/soporte/*                           # BCC en 3 flujos
├── permisos/xml/sec_arbol_sgh.xml
├── ayuda/ayuda.json
├── package.json / package-lock.json        # exceljs
└── src/migrations/187... (si falta adjuntos)

frontend/
├── src/app/sgh/emails/                     # pantalla BCC
├── src/app/sgh/reportes/*                  # ZIP, Adj., modelo
├── src/app/sgh/services/sgh.service.ts
├── src/app/sgh/sgh.module.ts
├── src/app/core/config/menu.config.ts
├── src/app/core/config/permisos.map.ts
└── src/app/cotizaciones/*                  # tarjeta BCC

docs/
├── SGH-EMAIL-BCC.md
├── PROPUESTA-SGH-REPORTES-ZIP.md
├── PROPUESTA-REPORTE-MODELO-HORAS.md
└── PROPUESTA-MONITOR-HORAS-ONLINE-VISIT.md
```

### 11.2 Chequeo de columnas de cliente (solo si `/sgh/clientes` falla)

```sql
ALTER TABLE public.sgh_client
  ADD COLUMN IF NOT EXISTS telegram_chat_id varchar(50),
  ADD COLUMN IF NOT EXISTS telegram_grupo   varchar(100);
```

Es una corrección de esquema local; en producción puede que ya existan.

### 11.3 Secuencia corta (resumen)

```bash
# 1. Respaldos
pg_dump -Fc -d db_gestionhoras_sigesp -f /backup/db.dump
tar -czf /backup/storage.tgz -C "$APP_DIR/backend" storage

# 2. Código
cd "$APP_DIR" && git pull     # o rsync/tar

# 3. Backend
cd "$APP_DIR/backend"
npm ci || npm install
npm run build

# 4. Migración obligatoria
psql -d db_gestionhoras_sigesp -v ON_ERROR_STOP=1 \
  -f src/migrations/1980000000000-sgh-email.sql

# 5. Reinicio
pm2 restart sigesp-api --update-env && pm2 save

# 6. Frontend
cd "$APP_DIR/frontend"
npm ci || npm install
npm run build
sudo nginx -t && sudo systemctl reload nginx

# 7. Verificación
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/api/docs
```

---

## 12. Checklist final

- [ ] Respaldo de base, storage y builds.
- [ ] Código copiado sin sobrescribir `.env` ni `storage`.
- [ ] `npm ci` y `npm run build` del backend.
- [ ] Migración `198` aplicada y `sgh.email` verificada.
- [ ] `exceljs` instalado y backend reiniciado.
- [ ] `SGH_ACTIVIDADES_STORAGE_ROOT` existe y tiene permisos.
- [ ] `npm ci` y `npm run build` del frontend.
- [ ] Nginx con SPA, proxy `/api/`, `client_max_body_size` y timeouts.
- [ ] Login y navegación general.
- [ ] Correos BCC visibles y probados.
- [ ] ZIP consolidado, ZIP por actividad, PDF con `Adj.` y modelo PDF/Excel.
- [ ] Monitor: resumen procesado con `online=1` y `visit=0`.
- [ ] Permisos `SGH/emails` (y GII) asignados.
- [ ] Logs sin errores y `pm2 status`/`systemctl status` en verde.
```
