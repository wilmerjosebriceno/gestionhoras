# GII — Despliegue en producción (VPS)

> **Manual completo de instalación:** `GII-MANUAL-INSTALACION.md`.
> Este documento detalla el empaquetado y la carga de datos.

**Regla:** el VPS no ve el ERP ni la base de extracción. Recibe **un paquete SQL**
preparado en origen y lo carga con un script. Nada de conexiones entre bases.

```
ESTACION DE EXTRACCION                         VPS
┌──────────────────────────────┐               ┌────────────────────────────┐
│ código PHP del ERP           │               │ db_gestionhoras_sigesp     │
│ documentación .md            │               │   └── gii                  │
│ MantisBT                     │               │                            │
│          │                   │               │                            │
│          ▼                   │               │                            │
│ extraer-todo.js  → CSV       │               │                            │
│          ▼                   │               │                            │
│ base de extracción (gii)     │               │                            │
│          ▼                   │               │                            │
│ empaquetar-grafo.js ─────────┼── paquete ───▶│ cargar-grafo.sh            │
│                              │   SQL + sh    │  10_schema · 20_grafo      │
└──────────────────────────────┘               │  90_verificar              │
                                               └────────────────────────────┘
```

---

## 1. En la estación de extracción

### 1.1 Extraer el conocimiento

```bash
cd backend
npm run gii:extraer
```

Variables necesarias:

```bash
SIGESP_ROOT=C:/xampp/htdocs/SigespERPv3/php
SIGESP_DOCS=C:/xampp/htdocs/SigespERPv3/documentos
SIGESP_DB=db_intt_2026
MANTIS_BASE_URL=http://217.216.51.39/mantis
MANTIS_API_TOKEN=***
```

Genera los CSV en `backend/scripts/gii/extraer/`.

### 1.2 Construir la base de extracción

La carga está automatizada:

```bash
npm run gii:cargar-extraccion
```

Aplica el esquema, limpia las tablas de trabajo, carga los CSV y ejecuta las
transformaciones (`eventos`, `procesos`, `mantis`, `escenarios`). Verifica los
conteos y falla si el grafo queda vacío.

> Esa base es desechable y **no existe en el VPS**.

### 1.3 Empaquetar

```bash
npm run gii:empaquetar
# o, para otro objetivo:
node scripts/gii/empaquetar-grafo.js --objetivo GESTIONSIGESP
```

Salida:

```
backend/releases/gii-release-20261118152930/
├── 00_LEEME.md
├── 10_schema.sql        31 KB
├── 20_grafo.sql        6,2 MB
├── 90_verificar.sql
├── cargar-grafo.sh
└── manifest.json
```

`releases/` está en `.gitignore`: los paquetes se generan, no se versionan.

### 1.4 Segundo objetivo: gestionsigesp

```bash
npm run gii:extraer-gestionsigesp
```

Genera `backend/releases/gii-gestionsigesp-<fecha>/20_grafo.sql` y lo carga en la
base del proyecto. Para el VPS:

```bash
psql -v ON_ERROR_STOP=1 -f gii-gestionsigesp-.../20_grafo.sql
```

Elimina y recarga solo las filas del objetivo `GESTIONSIGESP`; no toca el grafo del
ERP. Detalle en `GII-OBJETIVO-GESTIONSIGESP.md`.

Escenarios de regresión (Soporte/Mantis), después del grafo:

```bash
npm run gii:escenarios-gestionsigesp
# genera releases/gii-escenarios-gestionsigesp-<fecha>/20_escenarios.sql

psql -v ON_ERROR_STOP=1 -f 20_escenarios.sql
```

---

## 2. En el VPS

### 2.1 Requisitos

| Requisito | Detalle |
|---|---|
| PostgreSQL | 12 o superior |
| Base | `db_gestionhoras_sigesp` (o la del proyecto) |
| Usuario | dueño del esquema `gii` o con `CREATE` en la base |
| Codificación | `UTF8` o `LATIN9` (el texto ya viene normalizado) |
| Herramientas | `psql` y, opcionalmente, `sha256sum` |
| Disco | ~30 MB libres para el paquete y la carga |

### 2.2 Transferir

```bash
scp -r gii-release-20261118152930 usuario@vps:/tmp/
```

Opcional, verificar integridad:

```bash
cd /tmp/gii-release-*
sha256sum -c <(python3 - <<'EOF'
import json
m=json.load(open('manifest.json'))
for f,v in m['archivos'].items(): print(v['sha256'], f)
EOF
)
```

### 2.3 Respaldar antes de cargar

```bash
pg_dump -n gii -Fc -f /backup/gii-antes-$(date +%Y%m%d).dump "$PGDATABASE"
```

Si el esquema `gii` no existe todavía, este paso se omite.

### 2.4 Cargar

```bash
export PGHOST=127.0.0.1
export PGPORT=5432
export PGDATABASE=db_gestionhoras_sigesp
export PGUSER=gii_deploy
export PGPASSWORD='***'
# o bien: export DATABASE_URL=postgresql://gii_deploy:***@127.0.0.1:5432/db_gestionhoras_sigesp

cd /tmp/gii-release-*
bash cargar-grafo.sh
```

El script ejecuta, con `ON_ERROR_STOP=1`:

| Paso | Archivo | Efecto |
|---|---|---|
| 1 | `10_schema.sql` | crea/actualiza el esquema `gii` (idempotente) |
| 2 | `20_grafo.sql` | reemplaza el grafo del objetivo en **una transacción** |
| 3 | `90_verificar.sql` | falla si faltan módulos, eventos, relaciones o funciones |

### 2.5 Verificación esperada

```text
modulos      | 22
procesos     | 134
clases       | 1455
eventos      | 10966
escrituras   | 2197
llamadas     | 7697
relaciones   | 6526
escenarios   | 162

modulos_en_checklist | 20
```

---

## 3. Qué reemplaza y qué conserva

| Grupo | Tablas | En la carga |
|---|---|---|
| Conocimiento | `modulo`, `clase`, `funcionalidad`, `artefacto`, `proceso`, `evento`, `relacion`, `escenario` | **upsert** (se actualizan) |
| Dependientes | `proceso_clase`, `evento_artefacto`, `evento_llamada`, `escenario_cobertura` | **delete + load** |
| Operación | `incidente`, `impacto`, `ejecucion`, `mantis_*` | **se conservan** |

Verificado en una base limpia LATIN9:

1. Carga completa → 42.797 filas de conocimiento.
2. Se inserta una incidencia de prueba.
3. Se vuelve a ejecutar `20_grafo.sql`.
4. Conteos idénticos y la incidencia **sigue existiendo**.

---

## 4. Codificación

La base del proyecto usa **LATIN9** y la del ERP **UTF8**. El empaquetador
normaliza todo el texto a caracteres representables en ambas:

| Carácter | Reemplazo |
|---|---|
| `—` `–` | `-` |
| `“ ”` | `"` |
| `‘ ’` | `'` |
| `→` | `->` |
| `…` | `...` |
| `•` | `-` |
| fuera de `U+00FF` | `?` |

El archivo `20_grafo.sql` declara `SET client_encoding = 'UTF8'` y el servidor
convierte a la codificación de la base. Probado con acentos: `Almacén` y `Nómina`
quedan correctos en LATIN9 (`c3a9`, `c3b3` en UTF-8).

---

## 5. Seguridad

- El paquete **no contiene credenciales**.
- El usuario de carga solo necesita privilegios sobre `gii`; no requiere superusuario.
- No se copian las tablas `stg_*`.
- No se copian datos operativos (incidencias, impactos, ejecuciones).
- El paquete se genera en `releases/`, fuera de `dist/` (que `nest build` borra).
- Restringir el acceso al paquete: contiene estructura interna del ERP.

---

## 6. Rutina de release

| Cuándo | Acción |
|---|---|
| Cambia el ERP (nuevo release) | `npm run gii:extraer` |
| Se reconstruye la base de extracción | `npm run gii:empaquetar` |
| Se publica en el VPS | `bash cargar-grafo.sh` |
| Se agrega un objetivo nuevo | `--objetivo GESTIONSIGESP` |

**No** se ejecuta `importar-grafo.js` en producción: ese script es solo para
desarrollo, porque requiere las dos bases accesibles desde la misma máquina.

---

## 7. Diagnóstico

| Síntoma | Causa probable | Solución |
|---|---|---|
| `no existe la relación «proceso_clase»` | `search_path` sin `gii` | el paquete ya califica `gii.*`; use la versión actual |
| `Sin modulos para el objetivo` | el `20_grafo.sql` no llegó a ejecutarse | revisar el paso 2 |
| `Codificacion ... no soportada` | base en otra codificación | recrear en UTF8/LATIN9 |
| `permission denied for schema gii` | usuario sin privilegios | dar ownership o `GRANT CREATE` |
| `COPY ...` falla a mitad | disco o restricción | la transacción hace rollback completo |

---

## 8. Estado

| Elemento | Estado |
|---|---|
| Empaquetador | implementado y probado (6,2 MB, 42.797 filas de conocimiento) |
| Carga en base limpia LATIN9 | probada, con verificación y exit 0 |
| Recarga idempotente | probada, conserva incidencias |
| Extractor orquestado | implementado (`gii:extraer`) |
| Carga CSV → base de extracción | implementada y probada (25.798 filas) |
| Ciclo completo CSV → paquete → LATIN9 | probado en base limpia, exit 0 |
