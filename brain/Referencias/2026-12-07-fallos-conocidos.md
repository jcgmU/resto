# Fallos conocidos y no corregidos — inventario (hilo correcciones-pendientes)

> Lo mantiene el planner. Objetivo: `Handoffs/2026-12-07-1845-claude-a-planner.md`. Criterio: solo fallos reales. Las mejoras y los cambios de lo aprobado se anotan para el informe final, pero no se hacen.
> Base revisada: `feat/restaurar-como-estaba` en `07d84dd`, que contiene `origin/main`.

## Fuentes revisadas

- `brain/Verificaciones/` (diciembre, y las de octubre que dejaban algo abierto).
- Handoffs de noviembre y diciembre con "sin corregir", "informativo", "defecto previo", "heredado" o "lo decide el usuario".
- Para cada fallo anotado como corregido, se comprobó que su test de regresión existe en `07d84dd`.

## Abiertos: se corrigen en este hilo

| # | Fallo | Dónde | Origen | Estado |
|---|---|---|---|---|
| 1 | "Mesa Mesa 1": se antepone "Mesa " a una etiqueta que ya empieza por "Mesa" | `terminal-mesero/page.tsx` (468, 589, 949, 1055, 1140; la 511 ya lo evita a mano), `meseros/page.tsx` (330, 819, 910, 1235) y `dashboard/page.tsx` (575, 587, 590, 653, 706, 723, 1747, 1868, 2069, 2539, 2740) | Verificación `1525` y fila 43 del informe U5. `a18aa29` lo evitaba con `tableDisplayName` del kit, que `main` no tiene | Plan `2026-12-07-1850-planner-a-agy.md` |

## Ya corregidos (con el test de regresión en la punta)

| Fallo | Dónde quedó anotado | Corrección | Test en `07d84dd` |
|---|---|---|---|
| Modificador obligatorio en la terminal de mesero (400 `MODIFIER_REQUIRED` sin aviso) | Verificación `1525` | `8572d81` y `07d84dd` | `terminal-modifiers.test.tsx` |
| Solape de espacios idénticos | Verificación `1621` | `62d9d46` | tests de `floorplan` y del editor |
| Doble `BILL_REQUEST` al pedir la cuenta | Verificación `2026-12-04-0521` | `e600cf8`, llegó por `main` | `u1.bill-request.test.tsx`, `requestBillNote.test.ts` |
| "Opción" en el carrito, pedidos cobrados vistos como cancelados, scroll del KDS y contraste de "(Obligatorio)" | Verificación `0521` y ADR `2026-12-04-defectos-previos-wip.md` | `c398ac9` y anteriores, llegaron por `main` | `u17.modifiers.test.tsx` y otros del hilo |
| El estado del pedido en la PWA tarda más de 5 s | Verificación `0903` | `4704470`, llegó por `main` | `estado-pedido-lento.test.tsx` |
| "Pagado" y "Tu pedido sigue en preparación" a la vez después del cobro | Handoff `0821` | `3f9f0cc`, llegó por `main` | `texto-tras-cobro.test.tsx` |
| Tests de reservas que fallaban de tarde-noche UTC (`isToday`) | Handoff `1751` | ADR `2026-12-04-zona-horaria-restaurante.md` (`RESTAURANT_TIMEZONE` en session) | tests del hilo de zona horaria |

## No se tocan (no son fallos)

- El aviso de envío fallido de la terminal solo se probó con tests, no en la demo (verificación `1700`). Es un hueco de la prueba manual, no un fallo.
- La verificación de octubre `1405` dejó H4 y el contraste sin medir en el navegador. No hay un fallo comprobado.

## Para el informe final (mejoras, no se hacen)

- Los `formatTableDisplayTitle` locales de `dashboard/page.tsx` y de `components/mesas/` (`DeleteTablesDialog`, `EditTableModal`, `QrModal`) solo anteponen "Mesa" a etiquetas numéricas. No duplican el nombre, así que no son fallos. Unificarlos con `tableDisplayName` cambiaría lo que se ve con etiquetas como "Terraza 2", y eso no se hace.
- En `dashboard/page.tsx` (1747, 1868), cuando falta la etiqueta, el respaldo sigue siendo `Mesa ${tableId}`. La rama usaba `getTableDisplayName`, pero cambiarlo alteraría lo que se ve.
