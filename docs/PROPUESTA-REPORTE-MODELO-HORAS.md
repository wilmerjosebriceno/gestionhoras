# Propuesta: Reporte "Resumen de Horas" con el modelo del Excel enviado

**Fecha:** 2026-12-03
**Estado:** implementado (Excel 3 hojas + PDF resumen)
**Módulo:** SGH → Reportes (`/sgh/reportes`)
**Modelo analizado:** `resumen-monitor-horas_2026-10-29_2026-11-29_MariaRoa-v3 (1).xlsx`

> **Implementado el 2026-12-03.** Alcance: Excel con las tres hojas + PDF del
> Resumen por Nota; tarifas como parámetros (6.00/30.00); Detalle Original solo
> si hay segmentos de Scrin en el período.

---

## 1. Respuesta corta

**Sí se puede generar con el mismo modelo.** El archivo tiene tres hojas y todas
sus columnas se pueden alimentar con datos que ya existen en el sistema:

| Hoja del modelo | Fuente principal | ¿Se puede? |
|---|---|---|
| **Resumen por Nota** (44 notas, $6/h) | `reporteActividades` agrupado por nota | Sí |
| **Consultoria Noviembre** (15 actividades, $30/h) | `reporteActividades` filtrado por tipo | Sí |
| **Detalle Original** (181 segmentos con inicio/fin) | `sgh_scrin_activity` | Sí, si el período está sincronizado |

Lo único que **no está hoy en la base** son las dos tarifas del modelo
($6.00/h interna y $30.00/h de consultoría). Hay que definirlas como parámetro
del reporte o persistirlas por usuario.

---

## 2. Modelo detectado

### 2.1 Hoja "Resumen por Nota"

- Título y subtítulo:
  - `Resumen de Horas por Nota — Monitor de Actividades y Presentaciones`
  - `Empleado: MARIA ROA | Período: 29/10/2026 al 29/11/2026 | Tarifa actualizada: $6.00 / hora`
- Bloque de indicadores (filas 4-5):
  - Notas / Actividades, Total Registros, Total Minutos, Total Horas, Total Monto USD.
- Tabla (fila 7 en adelante):
  - `Nota | Empleado | Proyecto / Cliente | Cant. Registros | Minutos | Horas | Precio USD/h | Monto USD`
- Una fila por **nota** (texto completo, p. ej. `0026164: SFV - Ajustes...`),
  no por actividad.
- Fila final `TOTAL GENERAL`.
- Estilos: cabecera azul `#1E3A5F` con texto blanco, filas alternas
  `#F4F7FA`, bordes finos, Calibri 10/11, moneda `"$"#,##0.00`.
- Filtro automático y panel congelado.

### 2.2 Hoja "Consultoria Noviembre"

- Título: `Relación de Horas de Consultoría — Noviembre 2026`.
- Subtítulo: `Cliente | Consultor | Tarifa: $30.00 / hora`.
- Indicadores: Actividades, Total Horas, Tarifa USD/h (promedio), Total Consultoría USD.
- Tabla:
  - `Documento | Fecha | Cliente | Tipo | Módulo / Proceso | Consultor | Situación | Horas | Precio USD/h | Monto USD | Nota / Detalle`
- Una fila por **detalle de actividad** (documento + fecha + proceso).
- Fila final `TOTAL CONSULTORÍA NOVIEMBRE`.
- Mismo esquema visual que la hoja anterior.

### 2.3 Hoja "Detalle Original"

- Tabla cruda de segmentos de tiempo:
  - `Usuario | Estado | Proyecto Scrin | Empleado | Fecha | Inicio | Fin | Minutos | Horas | Precio USD/h | Monto USD | Offline | Nota`
- Una fila por segmento de tiempo (181 filas en el modelo).
- `Estado = Procesada`, `Offline = No/Sí`.
- Es la fuente del resumen: al agrupar por `Nota` se obtiene la hoja 1.

---

## 3. Mapeo a datos del sistema

### 3.1 Resumen por Nota

| Columna del modelo | Origen |
|---|---|
| Nota | `detalleNota || note` (texto completo de la nota) |
| Empleado | `nameUser` |
| Proyecto / Cliente | `scrin_project_name` de los segmentos; si no hay Scrin, `name` del reporte |
| Cant. Registros | Cantidad de segmentos de Scrin de la nota; si no hay, filas de detalle |
| Minutos | Suma de `duration_minutes` de Scrin; si no, `ROUND(SUM(hours) * 60)` |
| Horas | `ROUND(Minutos / 60, 2)`; si no hay Scrin, `SUM(hours)` |
| Precio USD/h | Tarifa interna (parámetro, por defecto 6.00) |
| Monto USD | `ROUND(Horas * Tarifa, 2)` |

La base es `reporteActividades` para identificar las notas visibles y aplicar el
rol. Los conteos, minutos y proyectos se toman de `sgh_scrin_activity` cuando
existen segmentos para la nota y el empleado; si no, se usa la fila de
actividad. Así el resumen coincide con el Detalle Original y con el modelo.

### 3.2 Consultoría

| Columna del modelo | Origen |
|---|---|
| Documento | `numdoc` |
| Fecha | `dateDocument` |
| Cliente | `name` |
| Tipo | `nameType` |
| Módulo / Proceso | `nameProcess` |
| Consultor | `nameUser` |
| Situación | `situation` |
| Horas | `hours` |
| Precio USD/h | Tarifa de consultoría (parámetro, por defecto 30.00) |
| Monto USD | `ROUND(Horas * Tarifa, 2)` |
| Nota / Detalle | `detalleNota || note` |

Se filtra por `nameType = 'Servicio Consultoria'` (id 7), que es el tipo que
usa el modelo. El usuario puede cambiarlo con el filtro "Tipo Actividad".

### 3.3 Detalle Original

| Columna del modelo | Origen (`sgh_scrin_activity`) |
|---|---|
| Usuario | `sgh_users.name_user` (o `employee_name`) |
| Estado | `sync_status` → Procesada / Pendiente |
| Proyecto Scrin | `scrin_project_name` |
| Empleado | `employee_name` |
| Fecha | `date_activity` |
| Inicio / Fin | `hour_ini` / `hour_fin` |
| Minutos | `duration_minutes` |
| Horas | `ROUND(duration_minutes / 60, 2)` |
| Precio USD/h | Tarifa interna |
| Monto USD | `ROUND(Horas * Tarifa, 2)` |
| Offline | `offline` → Sí / No |
| Nota | `note` |

La entidad ya existe y tiene exactamente esos campos. En la base local hay
datos de Scrin hasta el **2026-10-18**; el modelo cubre hasta el **2026-11-29**.
En producción la hoja se llena si el Monitor de Horas tiene sincronizado el
período.

---

## 4. Lo que falta definir

### 4.1 Tarifas

El modelo usa dos tarifas que no están en la base:

- **$6.00/h** para el resumen y el detalle (tarifa interna del empleado).
- **$30.00/h** para la hoja de consultoría.

`cot_tarifa` no sirve: maneja tarifas de venta por región/rango/modalidad
($70 a $115), no la tarifa interna del consultor.

Opciones:

| Opción | Ventaja | Desventaja |
|---|---|---|
| **A. Parámetros en el diálogo de exportación** (recomendada para la fase 1) | No cambia la base; el usuario ajusta $6/$30 cuando lo necesite | Hay que escribirlas cada vez |
| **B. Tabla `sgh_tarifa_usuario`** (`id_user`, `tarifa_interna`, `tarifa_consultoria`, vigencia) | Se recuerdan por consultor; historial | Migración y pantalla de mantenimiento |
| **C. Columnas en `sgh_users`** | Simple | Sin historial por fecha; mezcla configuración con el usuario |

### 4.2 Período del Detalle Original

- Si el rango no tiene filas en `sgh_scrin_activity`, la hoja puede:
  - omitirse con una nota, o
  - generarse vacía con el encabezado.
- Se recomienda **omitirla y avisar** para no entregar un archivo incompleto.

### 4.3 PDF

El Excel no trae configuración de impresión (sin área, orientación ni escala).
Para el PDF se propone un diseño propio con el mismo lenguaje visual:

- **PDF Resumen**: título, subtítulo, indicadores, tabla por nota y total general.
- **PDF Consultoría**: mismo formato, tabla por actividad y total.
- **Detalle Original**: solo en Excel (181 filas generarían muchas páginas).

---

## 5. Experiencia propuesta en el reporte

En la barra de acciones del Generador de Reportes, junto a los botones actuales:

```
[Generar Reporte] [Limpiar] [Exportar Excel] [Exportar PDF]
[Descargar adjuntos (ZIP) · N]
[Nuevo: Exportar modelo PDF] [Nuevo: Exportar modelo Excel]
```

Al hacer clic, se abre un diálogo pequeño:

- Tarifa interna USD/h (por defecto 6.00).
- Tarifa consultoría USD/h (por defecto 30.00).
- Incluir hoja "Detalle Original" (solo Excel; por defecto sí).

Luego descarga:

```
resumen-horas_2026-10-29_2026-11-29_MariaRoa.xlsx
resumen-horas_2026-10-29_2026-11-29_MariaRoa.pdf
```

Se respetan los filtros y el rol actuales: un no administrador solo puede
exportar sus propios datos.

---

## 6. Diseño técnico

### 6.1 Backend

| Componente | Cambio |
|---|---|
| `package.json` | Agregar `exceljs` (no hay librería XLSX en el backend) |
| `ReporteModeloService` (nuevo) | Construye las tres hojas y el PDF |
| `ActividadesController` | `GET /sgh/actividades/reporte/modelo/xlsx` y `.../modelo/pdf` |
| `SghModule` | Registrar el servicio |

Endpoints con los mismos filtros del reporte más:

```
&tarifaInterna=6&tarifaConsultoria=30&incluirDetalle=1
```

Flujo:

1. `reporteActividades(filtros, login)` → filas visibles.
2. Agrupar por nota para la hoja 1.
3. Filtrar `nameType = 'Servicio Consultoria'` para la hoja 2.
4. Consultar `sgh_scrin_activity` por fechas/usuarios para la hoja 3.
5. Generar el `.xlsx` con `exceljs` (3 hojas, estilos, fórmulas y totales).
6. Generar el PDF con `pdfmake` (reutilizando el patrón de
   `PdfReportsService`).

### 6.2 Estilos del Excel

- Fuente Calibri.
- Título `#1E3A5F` 14 bold; subtítulo `#4A5568` 10 italic.
- Cabecera `#1E3A5F`, texto blanco, bold.
- Indicadores `#EDF2F7`.
- Filas alternas `#F4F7FA`.
- Bordes finos.
- Formatos `#,##0`, `#,##0.00`, `"$"#,##0.00`.
- `freezePanes` y `autoFilter` como el modelo.
- Fórmulas `ROUND(...)` y `SUM(...)` en montos y totales.

### 6.3 Frontend

- `SghService`: `exportarModeloExcel(params)` y `exportarModeloPdf(params)` con
  `responseType: 'blob'`.
- `ReportesComponent`: diálogo de tarifas + descarga con `descargarBlob`.
- `reportes.component.html`: dos botones nuevos.

---

## 7. Alcance por fases

| Fase | Entregable | Esfuerzo |
|---|---|---|
| **1 (recomendada)** | Excel con las 3 hojas + PDF Resumen + diálogo de tarifas | ~2.5 días |
| 2 | PDF Consultoría + logo de empresa en el PDF | ~0.5 día |
| 3 | Tarifas persistidas por usuario (`sgh_tarifa_usuario`) y pantalla de mantenimiento | ~1 día |
| 4 | Programación/automatización mensual del reporte | ~1 día |

La fase 1 ya entrega el modelo completo en Excel y el resumen imprimible.

---

## 8. Pruebas previstas

| Prueba | Esperado |
|---|---|
| Excel con 3 hojas | Nombres, columnas y orden del modelo |
| Resumen por Nota | 44 notas, totales de registros/minutos/horas/monto |
| Consultoría | Solo actividades de tipo Servicio Consultoría |
| Detalle Original | Inicio, fin, minutos, offline y nota por segmento |
| Fórmulas y formatos | Montos y totales calculados; moneda y miles |
| Filtros del reporte | El archivo respeta fechas, consultor, cliente, tipo y proceso |
| Usuario no administrador | Solo sus datos |
| Rango sin datos | Mensaje claro, sin archivo vacío |
| PDF Resumen | Mismos totales y estilo del modelo |
| Apertura en Excel/LibreOffice | Sin errores ni columnas corridas |

---

## 9. Decisiones resueltas

1. **Alcance:** Excel con las 3 hojas + PDF del Resumen por Nota.
2. **Tarifas:** parámetros con 6.00 y 30.00 por defecto.
3. **Detalle Original:** solo se incluye si hay segmentos de Scrin en el período.
4. **Nombre del archivo:** `resumen-horas_{desde}_{hasta}_{usuario}`.

---

## 10. Implementación realizada

| Componente | Archivo |
|---|---|
| Servicio del modelo | `backend/src/sgh/reporte-modelo.service.ts` |
| Tipos compartidos | `backend/src/sgh/reporte-modelo.types.ts` |
| PDF del resumen | `backend/src/sgh/pdf-reports.service.ts` (`modeloResumen`) |
| Endpoints | `backend/src/sgh/actividades.controller.ts` |
| Registro del módulo | `backend/src/sgh/sgh.module.ts` |
| Dependencia Excel | `exceljs` |
| Frontend | `sgh.service.ts`, `reportes.component.ts/html` |
| Ayuda | `backend/ayuda/ayuda.json` |

Endpoints:

```
GET /api/v1/sgh/actividades/reporte/modelo/xlsx
GET /api/v1/sgh/actividades/reporte/modelo/pdf
    ?fecini&fecfin&idType&idProcess&idUser&idClient&online
    &tarifaInterna=6&tarifaConsultoria=30
```

### Verificación realizada

| Prueba | Resultado |
|---|---|
| Excel con 3 hojas (Resumen, Consultoría, Detalle) | correcto |
| Resumen por Nota (Maria Roa, septiembre) | 51 notas, 170 registros, 9.494 min, 158,18 h, $949,08 |
| Detalle Original | 170 segmentos con inicio/fin/minutos/offline |
| Consultoría sin datos | hoja con mensaje, sin romper el archivo |
| PDF del resumen | 3 páginas, indicadores y total general |
| Usuario no administrador | solo sus datos (Carlos Guedez) |
| Rango sin datos | HTTP 404 |
| Fechas invertidas | HTTP 400 |
| Descarga desde el navegador | Excel y PDF con HTTP 200 |
| Builds backend/frontend | correctos |

> Nota: en la base local `sgh_scrin_activity` solo llega hasta el 2026-10-18;
> la hoja Detalle Original se genera con los segmentos disponibles del período.
> En producción depende de la sincronización del Monitor de Horas.
