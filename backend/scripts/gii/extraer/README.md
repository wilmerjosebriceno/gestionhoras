# Extraccion del grafo GII

Estos scripts corren **en la estacion de extraccion**, no en el VPS. Leen el
codigo fuente del ERP y la documentacion, y producen los CSV que alimentan la
base de extraccion.

## Requisitos

- Node.js 18+
- Acceso de lectura a la base del ERP (para el catalogo de tablas)
- El codigo PHP del ERP y su documentacion `.md`

## Variables

| Variable | Uso | Ejemplo |
|---|---|---|
| `SIGESP_ROOT` | backend PHP del ERP | `C:/xampp/htdocs/SigespERPv3/php` |
| `SIGESP_DOCS` | documentacion `.md` | `C:/xampp/htdocs/SigespERPv3/documentos` |
| `SIGESP_DB` | base del ERP para el catalogo | `db_intt_2026` |
| `SIGESP_SCHEMA` | esquema del ERP | `public` |
| `MANTIS_BASE_URL` | MantisBT | `http://host/mantis` |
| `MANTIS_API_TOKEN` | token de API | `***` |
| `MANTIS_PROJECTS` | proyectos | `174,363,114,369` |

## Ejecucion

```bash
cd backend
node scripts/gii/extraer/extraer-todo.js
```

Orden interno:

| Paso | Script | Salida |
|---|---|---|
| 1 | `catalogo-tablas.js` | `tablas_bd.txt` |
| 2 | `scan-sigesp.js` | `archivos.csv`, `tablas.csv`, `tablas_compartidas.csv` |
| 3 | `build-graph.js` | `gii_modulos.csv`, `gii_clases.csv`, `gii_artefactos.csv`, `gii_relaciones.csv` |
| 4 | `extract-events.js` | `gii_eventos.csv` |
| 5 | `parse-docs.js` | `docs_procesos.csv`, `docs_proceso_clase.csv`, `docs_clases.csv` |
| 6 | `import-mantis.js` | `mantis_incidentes.csv`, `mantis_notas.csv`, `mantis_archivos.csv` |

## De CSV a base de extraccion

La carga esta automatizada:

```bash
node scripts/gii/extraer/cargar-extraccion.js
# o: npm run gii:cargar-extraccion
```

El script:

1. Aplica el DDL canonico (`src/migrations/1970000000000-gii-schema.sql`).
2. Limpia las tablas de trabajo (la base de extraccion es desechable).
3. Carga los CSV en `gii.modulo`, `clase`, `artefacto`, `relacion` y en las
   tablas `stg_*`.
4. Ejecuta las transformaciones de `extraer/sql/`:
   `eventos.sql`, `procesos.sql`, `mantis.sql`, `escenarios-mantis.sql`.
5. Verifica los conteos y falla si el grafo queda vacio.

Opciones:

```bash
node scripts/gii/extraer/cargar-extraccion.js --destino db_intt_2026 --csv ./ruta
```

Esa base es la entrada del empaquetador:

```bash
npm run gii:empaquetar
```
