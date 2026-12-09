---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: ventas-del-dia
ronda: 1
creado: 2026-12-05T02:30:00
criterios_de_aceptacion:
  - "Total, tickets y promedio coinciden con los pagos del dia en Postgres, incluidos los casos cercanos a medianoche"
  - "Admin y gerente 200; el resto 403; sin datos de otro restaurante"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Handoffs/2026-12-05-0130-claude-a-planner.md (objetivo)"
  - "brain/Handoffs/2026-12-05-0145-planner-a-agy.md (plan)"
  - "brain/Handoffs/2026-12-05-0200-agy-a-planner.md (ejecución)"
  - "C:/Users/jcgm1/Projects/resto-integracion, rama feat/ventas-del-dia, 668f644 sobre 4636867"
---

# listo-para-verificar - ventas-del-dia - ronda 1

**`668f644` cumple los criterios.** Es un solo commit, `feat(dashboard): show real daily sales and average ticket`, sobre `4636867`, con "Based on 8f3c5f5." en el cuerpo. No se ha hecho push.

## Qué cambia respecto a `8f3c5f5`

| `8f3c5f5` | `668f644` |
|---|---|
| Añade `decimal.js` | **Sin dependencias nuevas.** El total se lee en céntimos con `BigInt`, sin pasar por `Number`. El promedio redondea la mitad hacia arriba. El repositorio devuelve `_sum.amount.toFixed(2)`. `pnpm-lock.yaml` no cambia |
| Zona del navegador en `?tz=` | **`RESTAURANT_TIMEZONE` en la config de `ordering`**, con la misma validación que `session`: `America/Bogota` por defecto y error si está vacía o es inválida. Llega por el constructor de `GetTodaySales`. Se ignora `?tz=` |
| `authzRoles.ts`, que no existe en `main` | Rol en línea en `reports.routes.ts`: `admin` o `manager`, sin distinguir mayúsculas. Sin rol, 403 |
| Gateway `'/v1/reports/*'` | Ruta exacta `GET /v1/reports/sales/today` con `requiredRoles: ['admin', 'manager']` |
| `StatusCard`, que no existe en `main` | `BentoCard` y `KpiValue tone="neutral"` |
| Test de contrato sin token interno | `services/ordering/test-real/sales_report.contract.test.ts` con `internalRequest` |
| `services/ordering/README.md` nuevo | Una fila ampliada en el `README.md` raíz, y `RESTAURANT_TIMEZONE` en `ordering` en `docker-compose.yml` |

También se quedan: la tarjeta solo se muestra a admin y gerente; ignora una respuesta vieja que llega tarde; recarga al volver a la pestaña; tiene los estados de carga, "Sin ventas hoy" y error con "Reintentar". El flag `analytics` pasa a `true`.

## Qué comprobé

En un clon limpio de `668f644`:

| Chequeo | Resultado |
|---|---|
| build, tsc, lint y `check:a4` | exit 0. Lint: 0 errores. `check:a4` pasa |
| `pnpm -r run test` | exit 0. 148 de 148 suites y 1317 de 1317 tests |
| `pnpm test:hardening` con `TZ=UTC` | exit 0. 44 de 44 suites, 374 de 374 tests y 7 de 7 E2E. Se ejecuta `sales_report.contract.test.ts` |

**Rojo**, con el `src` de `4636867` y sin los archivos nuevos:
- **Config de zona:** fallan los 4 tests.
- **Gateway:** fallan los 6, con 404.
- **Ruta de `ordering`, dominio y tarjeta:** no compilan, porque los módulos no existen.
- **Test 6 de `panel.routes`:** falla; los otros 19 pasan.

**Medianoche en Postgres real** (test E):
- Con `now` a las 23:30 del 4 en Bogotá, entran los pagos de `2026-12-04T05:00:00.000Z` y `2026-12-05T04:59:59.999Z`.
- Quedan fuera el milisegundo anterior y `05:00:00.000Z` del día 5.
- El otro restaurante tiene un pago en la misma ventana y no aparece.

## Avisos

- La primera corrida de agy de `test:hardening` falló una vez en `cart_reservation_concurrency.test.ts`, test 4, que no es de este hilo, y pasó al relanzar. En mi corrida pasó todo a la primera. `kds.test.tsx` pasó en las dos corridas.

## En qué fijarte en el navegador

- **Como admin o gerente,** el panel muestra "Ventas del Día" y "Ticket Promedio" con cifras reales, y "Sin ventas hoy" si aún no hay pagos.
- **Como mesero o caja,** no aparecen las tarjetas, y la API responde 403.
