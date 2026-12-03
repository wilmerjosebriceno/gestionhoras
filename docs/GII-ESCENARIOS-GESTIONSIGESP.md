# GII — Escenarios de regresión de `GESTIONSIGESP` (Soporte/Mantis)

**Fecha:** 2026-11-18
**Estado:** 17 escenarios cargados y visibles en el objetivo `GESTIONSIGESP`.

---

## 1. Fuente

| Fuente | Uso |
|---|---|
| `sigespweb.tickets` | 31 tickets de Soporte |
| `sigespweb.ticket_messages` | contexto adicional (no usado en el texto) |
| `gii.incidente` | resumen, causa raíz y resolución de la incidencia Mantis vinculada |
| `gii.mantis_nota` | notas de Mantis para enriquecer pasos y resultado |

Los tickets son en su mayoría del ERP (nómina, SEP, CxP, contabilidad), pero cada uno
es un caso real atendido desde **Soporte**. Por eso el escenario se liga al módulo
`GS-SOPORTE`: prueba que el ciclo del ticket no vuelve a fallar.

---

## 2. Reglas de generación

1. Se agrupan tickets por **título normalizado** para no duplicar regresiones.
2. Si **todos** los tickets de un grupo están cancelados, el grupo se omite.
3. Un escenario por grupo, con el ticket de mayor prioridad como representante.
4. `origen = 'soporte'`.
5. Prioridad: `P1 → 1`, `P2 → 2`, `P3/P4 → 3`.
6. `pasos` incluye la descripción y las notas de Mantis.
7. `resultado_esperado` usa la resolución de Mantis; si no existe, el flujo debe
   completar sin reproducir el error.
8. Cobertura: módulo `GS-SOPORTE`. Si el texto menciona un módulo del portal con
   término fuerte (`sgh`, `gpi`, `gcd`, `gii`, `portal`, `agente`, `ayuda`…), se
   agrega ese módulo a la cobertura.

La generación es idempotente: elimina los `GS-ESC-%` y `GS-FUN-%` anteriores y
recrea el conjunto.

---

## 3. Resultado

| Métrica | Valor |
|---|---|
| Tickets analizados | 31 |
| Grupos únicos | 21 |
| Escenarios generados | **17** |
| Cobertura | 17 (todos en `GS-SOPORTE`) |
| Funcionalidad | `GS-FUN-SOPORTE` |
| Origen | `soporte` |

Cobertura del módulo:

```text
GS-SOPORTE · 89 eventos · 22 escrituras · 17 escenarios · estado: Cubierta
```

---

## 4. Verificación

Evento **`SoporteService.crear`**:

| Vista | Resultado |
|---|---|
| Checklist | `GS-SOPORTE` — 17 escenarios |
| Panel “Ver escenarios” | 17 casos, ordenados por prioridad |
| Primero | `GS-ESC-SOP-000004 · FALLA NOMINA COMISION DE SERVICIO · P1` |
| Métricas | módulo Soporte en estado **Cubierta** |
| Consola | sin errores |

También se verificó que el grafo del ERP y sus 162 escenarios no se modificaron.

---

## 5. Comando

```bash
npm run gii:escenarios-gestionsigesp
# solo generar el paquete:
node scripts/gii/importar-escenarios-gestionsigesp.js --sin-cargar
```

Salida:

```
backend/releases/gii-escenarios-gestionsigesp-<fecha>/
├── 20_escenarios.sql
└── manifest.json
```

En el VPS, **después** de cargar el grafo de `GESTIONSIGESP`:

```bash
psql -v ON_ERROR_STOP=1 -f 20_escenarios.sql
```

---

## 6. Cambio de esquema

`gii.escenario.origen` ahora admite `soporte` además de `mantis | experto | doc`.
El DDL canónico incluye el `ALTER` idempotente y el paquete de despliegue lo
replica.

---

## 7. Limitaciones

| Tema | Detalle |
|---|---|
| Tickets del ERP | no generan cobertura en módulos del portal; se asignan a Soporte |
| Módulos sin evidencia | SGH, Cotizaciones, GPI, GCD, GII, etc. siguen sin escenarios propios |
| Mensajes del ticket | no se incluyen todavía en los pasos |
| Duplicados | se agrupan por título; variaciones de redacción generan grupos distintos |
| Automatización | todos los escenarios son manuales (`automatizable = false`) |

Para cubrir el resto de módulos del portal se necesitan tickets/incidencias
específicas de esas funcionalidades (o sesiones de experto).
