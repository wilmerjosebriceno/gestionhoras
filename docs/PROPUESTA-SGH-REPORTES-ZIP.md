# Propuesta: descarga de adjuntos (ZIP) desde el Generador de Reportes — SGH

**Fecha:** 2026-12-03
**Estado:** implementado (alcance aprobado: ZIP consolidado + columna «Adj.» en el PDF)
**Módulo:** SGH → Reportes (`/sgh/reportes`)
**Complementa:** `docs/adjuntos-actividad.md`

> **Alcance final:** ZIP consolidado por filtros, botón **ZIP** por actividad
> en la columna **Adjuntos** de la tabla (mismo procedimiento que
> `sgh/actividades`) y columna **Adj.** en el PDF. Excel no incluye la columna.

---

## 1. Pregunta

¿Se pueden incorporar al **Generador de Reportes** de Gestión de Horas los archivos
ZIP de los adjuntos de las actividades, para descargarlos desde el propio reporte?

**Respuesta corta:** sí. La infraestructura ya existe casi completa; falta exponerla
en el reporte y agregar un ZIP consolidado por filtros. El esfuerzo es bajo.

---

## 2. Lo que ya existe (verificado en código y base)

| Pieza | Estado |
|---|---|
| Almacenamiento de adjuntos por actividad | `backend/storage/actividades/{yyyy}/{numdoc}/` |
| Metadatos | tabla `sgh_activity_attachment` (con `deleted_at`) |
| Índice de consulta | `idx_sgh_attach_activity (id_activity) WHERE deleted_at IS NULL` |
| ZIP por actividad | `GET /api/v1/sgh/actividades/:id/attachments/zip` |
| Generación del ZIP | `archiver` en streaming, sin archivos temporales |
| Descarga en el navegador | helper `descargarBlob` + `SghService.descargarAdjuntosZip(id)` |
| Conteo de adjuntos | `getCatalogo` ya devuelve `adjuntosCount` |
| Reporte | `GET /api/v1/sgh/actividades/reporte` devuelve `idActivity`, `numdoc`, etc. |

Datos actuales en desarrollo: **3 adjuntos en 3 actividades**.

**Conclusión:** no hay que crear almacenamiento, ni un formato nuevo, ni subir nada.
Solo reutilizar lo que ya funciona.

---

## 3. Brecha actual

El Generador de Reportes:

- No muestra cuántos adjuntos tiene cada actividad.
- No permite descargar el ZIP de una fila.
- No permite descargar en un solo ZIP los adjuntos de **todas** las actividades
  que cumplen los filtros del reporte.

Además, el reporte devuelve **una fila por detalle de horas**, por lo que una misma
actividad puede aparecer varias veces. Cualquier ZIP consolidado debe **deduplicar
por `idActivity`**.

---

## 4. Propuesta funcional

Tres piezas, independientes entre sí:

### 4.1 Conteo de adjuntos en el reporte

- Nueva propiedad `adjuntosCount` en cada fila de `reporteActividades`.
- En el encabezado: resumen `N adjunto(s) en M actividad(es)` (implementado).
- En la tabla: columna **Adjuntos** con `📎 n` y botón `⬇ ZIP` (implementado).
- En PDF: columna **Adj.** con el conteo (implementado).
- En Excel: columna **Adjuntos** *(no incluido en el alcance final)*.

### 4.2 ZIP por actividad desde el reporte

- Botón `⬇ ZIP` en cada fila con adjuntos (implementado).
- Badge `📎 n` informativo, sin navegar, para no perder el reporte generado.
- Reutiliza el endpoint y el servicio que ya existen
  (`/actividades/:id/attachments/zip`).
- Descarga `actividad-{numdoc}-adjuntos.zip`.

### 4.3 ZIP consolidado por filtros

- Botón **Descargar adjuntos (ZIP)** junto a *Exportar Excel* / *Exportar PDF*.
- Envía los mismos filtros del reporte (fechas, tipo, proceso, cliente,
  consultor, modalidad).
- El backend arma un único ZIP en streaming con una carpeta por actividad.

---

## 5. Diseño técnico

### 5.1 Backend — conteo

En `ActividadesService.reporteActividades`, agregar al `SELECT` final:

```sql
LEFT JOIN LATERAL (
  SELECT COUNT(*)::int AS total
  FROM sgh_activity_attachment a
  WHERE a.id_activity = TMP."idActivity"
    AND a.deleted_at IS NULL
) att ON TRUE
```

y exponer `COALESCE(att.total, 0) AS "adjuntosCount"`.

Se prefiere `LATERAL` al subquery agrupado de `getCatalogo` porque el reporte ya
viene acotado por fechas: se consulta el índice solo para las actividades
visibles, sin recorrer toda la tabla de adjuntos.

### 5.2 Backend — ZIP consolidado

Nuevo endpoint:

```
GET /api/v1/sgh/actividades/reporte/adjuntos/zip
    ?fecini&fecfin&idType&idProcess&idUser&idClient&online
```

Comportamiento:

1. Ejecuta `reporteActividades(filtros, login)` para obtener **las filas que el
   usuario puede ver**. Así se hereda la regla de rol: un no administrador solo
   descarga sus propias actividades.
2. Deduplica por `idActivity` y conserva el orden del reporte.
3. Busca los adjuntos vigentes de esas actividades (`deleted_at IS NULL`).
4. Si no hay ningún adjunto: **404** con mensaje claro (el frontend muestra aviso,
   no descarga un ZIP vacío).
5. Genera el ZIP con `archiver` (nivel 9) y lo envía en streaming, con
   `Content-Disposition: attachment; filename="adjuntos-reporte-{fecini}_{fecfin}.zip"`.
6. Omite archivos físicos faltantes; si no queda ninguno, 404.
7. En error del stream, responde 500 si aún no envió cabeceras; si ya empezó,
   corta la respuesta.

Nuevo método en `ActivityAttachmentsService`:

```ts
async zipDeActividades(
  actividades: Array<{ idActivity: number; numdoc: string }>,
): Promise<{ archivo: ZipArchive; nombre: string; total: number }>
```

- Una sola consulta con `idActivity IN (...)` y luego agrupación en memoria.
- Para reportes muy grandes, procesar los ids en bloques (p. ej. 500) para no
  armar un `IN` gigante.
- Reutiliza el helper `nombreUnicoEnZip` dentro de cada carpeta.
- Se puede refactorizar `zipDeActividad` para compartir el mismo helper de
  "agregar adjuntos al archivo", sin cambiar su contrato.

### 5.3 Estructura del ZIP

```
adjuntos-reporte-2026-01-01_2026-01-31.zip
├── 2026-00000001/
│   ├── acta-visita.pdf
│   └── foto-soporte.jpg
├── 2026-00000002/
│   └── informe.pdf
└── 2026-00000003/
    └── captura.png
```

- Carpeta = `numdoc` (ya incluye el año y es único).
- Nombre interno = nombre original del archivo.
- Se sanean `/`, `\` y `..` del nombre para evitar *zip slip*.

### 5.4 Frontend

`reportes.component.ts`:

- `totalAdjuntos` y `actividadesConAdjuntos` calculados desde `filas`
  (deduplicando por `idActivity`).
- `descargarAdjuntosReporte()`: llama al endpoint consolidado con los filtros
  actuales, muestra `swal.cargando(...)` y descarga con `descargarBlob`.
- `descargarAdjuntosFila(f)`: reutiliza `descargarAdjuntosZip(f.idActivity)`.
- Añadir `adjuntosCount` a `FilaReporte` y a la exportación CSV.

`reportes.component.html`:

- Botón **Descargar adjuntos (ZIP)** en la barra de acciones, deshabilitado si
  no hay adjuntos.
- Columna **Adjuntos** en la tabla.
- Resumen de adjuntos en la cabecera del resultado.

`SghService`:

```ts
descargarAdjuntosReporte(params): Observable<Blob> {
  return this.http.get(
    `${this.api}/actividades/reporte/adjuntos/zip`,
    { params, responseType: 'blob' },
  );
}
```

---

## 6. Seguridad

| Riesgo | Mitigación |
|---|---|
| Ver adjuntos de otros usuarios | El ZIP consolidado se arma desde `reporteActividades`, que ya aplica el rol de `sgh_users`. |
| Pedir actividades arbitrarias | El cliente no envía ids: solo filtros; el backend resuelve el conjunto visible. |
| *Zip slip* | Se sanean los nombres internos; la ruta física sale de `stored_name`, no del nombre original. |
| Archivos borrados | Solo `deleted_at IS NULL`; los faltantes en disco se omiten. |
| ZIP vacío | 404 con mensaje; el frontend avisa. |
| Descargas pesadas | Streaming con `archiver`; sin buffer completo en memoria. |
| Ruta del endpoint | `reporte/adjuntos/zip` tiene 3 segmentos, no colisiona con `:id` ni `:id/pdf`. |

---

## 7. Alternativas descartadas

| Alternativa | Motivo |
|---|---|
| Generar el ZIP en el navegador pidiendo un ZIP por actividad y uniéndolos | Muchas peticiones, consumo de memoria y complejidad; el servidor ya sabe hacerlo. |
| Guardar ZIPs persistidos | Duplica espacio y se desactualizan al subir/eliminar adjuntos. El ZIP al vuelo es más simple. |
| Incluir un enlace de descarga en el PDF | El PDF no es un buen contenedor de enlaces y el ZIP es dinámico. |
| Un endpoint que reciba la lista de `idActivity` | Abre la puerta a consultar actividades fuera del filtro/rol. |

---

## 8. Alcance implementado

Se aprobó la opción **C** (solo ZIP consolidado) y **sí** incluir el conteo en el
PDF. El resultado final es:

| Pieza | Estado |
|---|---|
| `adjuntosCount` en `reporteActividades` | implementado |
| Columna **Adj.** en el PDF | implementado |
| ZIP consolidado por filtros | implementado |
| ZIP por actividad en la columna **Adjuntos** | implementado |
| Botón por fila / columna en Excel | no incluido (fuera del alcance) |

El botón consolidado muestra el total (`Descargar adjuntos (ZIP) · N`) y la
cabecera del resultado indica `N adjunto(s) en M actividad(es)`. Cada fila con
adjuntos muestra `📎 n` y un botón `⬇ ZIP` que descarga solo esa actividad,
igual que en `sgh/actividades`.

---

## 9. Implementación realizada

1. `reporteActividades`: `LEFT JOIN LATERAL` para `adjuntosCount`.
2. `ActivityAttachmentsService.zipDeActividades`: ZIP por bloques, carpeta por
   `numdoc`, nombres saneados y deduplicados.
3. `ActividadesController`: `GET reporte/adjuntos/zip`.
4. `SghService.descargarAdjuntosReporte`.
5. `ReportesComponent`: totales, botón consolidado y descarga con `descargarBlob`.
6. `ReportesComponent.descargarAdjuntosFila`: ZIP de una actividad reutilizando
   `SghService.descargarAdjuntosZip` (el mismo endpoint de `sgh/actividades`).
7. Columna **Adjuntos** con badge `📎 n` y botón `⬇ ZIP` en la tabla.
8. `PdfReportsService.reporte`: columna **Adj.**.
9. Ayuda de `SGH/reportes` actualizada.

---

## 10. Verificación realizada

| Prueba | Resultado |
|---|---|
| Reporte con 2 actividades con adjuntos | `adjuntosCount = 1` en cada una |
| ZIP consolidado (admin) | **200**, `application/zip`, 2 carpetas |
| ZIP por actividad desde el reporte | descarga `actividad-{numdoc}-adjuntos.zip` |
| Contenido del ZIP | `2026-00000719/SACS.jpeg`, `2026-00000721/WhatsApp Image….jpeg` |
| ZIP con usuario no administrador | solo sus actividades |
| Filtro sin adjuntos | **404** |
| PDF | columna **Adj.** con el valor `1` |
| Botón en el navegador | habilitado con `· 2`; resumen `2 adjunto(s) en 2 actividad(es)` |
| Descarga desde el navegador | petición **200** |

> Nota: en el equipo local los 3 registros de `sgh_activity_attachment` no
> tienen archivo físico (el `.env` apunta a `/var/www/...` de producción). La
> prueba del ZIP se hizo con una raíz temporal y archivos de prueba. En el VPS
> los archivos deben existir en `SGH_ACTIVIDADES_STORAGE_ROOT`.

---

## 11. Decisiones resueltas

1. Alcance: ZIP consolidado **+ ZIP por actividad** (columna Adjuntos).
2. Conteo en PDF: **sí**.
3. Carpeta interna: `numdoc` (`2026-00000001/`).
4. Sin adjuntos: **404** con aviso; no se genera un ZIP vacío.
5. Columna Adjuntos en Excel: **no incluida**; solo en pantalla y PDF.

---

## 12. Archivos modificados

```
backend/
├── src/sgh/actividades.service.ts          # adjuntosCount
├── src/sgh/actividades.controller.ts       # endpoint ZIP consolidado
├── src/sgh/activity-attachments.service.ts # zipDeActividades + saneo
├── src/sgh/pdf-reports.service.ts          # columna Adj. en el PDF
└── ayuda/ayuda.json                        # ayuda de SGH/reportes

frontend/
├── src/app/sgh/services/sgh.service.ts             # descargarAdjuntosReporte
├── src/app/sgh/reportes/reportes.component.ts      # consolidado + ZIP por actividad
└── src/app/sgh/reportes/reportes.component.html    # botón consolidado + columna Adjuntos

docs/
└── PROPUESTA-SGH-REPORTES-ZIP.md
```
