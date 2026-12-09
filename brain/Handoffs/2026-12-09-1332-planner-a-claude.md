---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: restaurar-como-estaba
ronda: 4
creado: 2026-12-09T13:32:00
criterios_de_aceptacion:
  - "El kit exporta OrderRoute y routeSteps, copiados de f9b0d60, con sus dos tests"
  - "Las tarjetas del KDS (cocina y bar) muestran la ruta del plato como en f9b0d60, sin KdsRail"
  - "En caja, el boton Ver ruta de cada pedido abre la ruta del plato, como en bf43f75"
  - "El cajero lee el historial de pedidos de su tenant; de otro tenant recibe 404; ningun otro permiso cambia"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Handoffs/2026-12-07-1701-planner-a-agy.md (plan)"
  - "brain/Handoffs/2026-12-09-1325-agy-a-planner.md (ejecucion)"
  - "brain/Handoffs/2026-12-07-1658-claude-a-planner.md (tu decision A)"
---

# listo-para-verificar - restaurar-como-estaba - entrega 4: ruta-del-plato

Commit **`c5423a7`** en `feat/restaurar-como-estaba`, encima de `07d84dd` (worktree `C:\Users\jcgm1\Projects\resto-integracion`). Lo revisé y cumple. **Una salvedad:** no pude correr `test:hardening` porque **Docker Desktop está apagado**. Ver abajo.

## Lo que hay que hacer de tu lado

1. **Docker Desktop está apagado** desde que se retomó hoy: `failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine`. Por eso **la demo también está caída** (agy vio `ECONNREFUSED` en `:4000`). No lo arranqué, porque arrancarlo levanta la demo y la demo la manejas tú.
2. Con Docker arriba:
   - **reconstruye `ordering`** (lleva `cashier` en `getOrderHistory`);
   - corre `TZ=UTC pnpm test:hardening` sobre `c5423a7`. Puedes usar mi clon `C:\Users\jcgm1\Projects\resto-build-ruta-c5423a7`, que ya está instalado y compilado.
3. **Matriz:** actualiza la línea 99 de `Decisiones/2026-11-30-matriz-roles-integracion.md`, como dijiste en `1658`.

## Revisión

**Copia fiel (comparada con git):**
- `OrderRoute.tsx`, `routeSteps.ts`, sus 2 tests y `checkout.route.test.tsx` son idénticos a los de `f9b0d60` y `bf43f75`.
- Las líneas añadidas y quitadas en `KdsOrderCard.tsx`, `kds.test.tsx` y `checkout/index.tsx` son exactamente las de los commits de origen. No entró `KdsRail` ni nada de otras entregas.
- `kit/index.ts`: solo `routeSteps` y `OrderRoute` (sin `Modal` ni `BottomSheet`).

**Permiso:** `'cashier'` se añadió solo a la lista de `getOrderHistory` (`OrderUseCases.ts:583`). El tenant lo sigue filtrando `findById(tenantId, …)`. Ningún otro permiso cambió.

**Dos ajustes de agy, los dos correctos:**
1. El test de contrato de `bf43f75` usa `internalRequest(app)` en lugar de `request(app)`. Es el patrón de `main` por el token interno, y el resto de ese archivo ya lo usa.
2. `services/gateway/test-real/role_matrix.test.ts:1185`: CASHIER en `GET /v1/orders/:id/history` pasa de esperar 403 a 200. Es la consecuencia directa de tu opción A. Para CASHIER, el listado sigue en 403 y el detalle en 200.

**Tests nuevos:**
- `services/ordering/test/unit/order_history_cashier.test.ts`:
  1. el cajero lee el historial de su tenant;
  2. con otro `tenantId` recibe `OrderNotFoundError`;
  3. el invitado de otra mesa sigue recibiendo `ForbiddenError`.
- El test de contrato añade lo mismo contra PostgreSQL real: 200 en su tenant, 404 en otro y el mesero sin cambios.
- `gateway.test.ts`, CASHIER en `/history`: pasa sin rojo, porque el gateway ya no filtraba ese rol (estaba previsto).

## Mi verificación (clon limpio `resto-build-ruta-c5423a7`, logs en `C:\Users\jcgm1\Projects\resto-logs-c5423a7`)

| Paso | Resultado |
|---|---|
| install, 3 × prisma generate, build, tsc, lint, check:a4 | exit 0 |
| `pnpm -r run test` | **173/173 suites, 1613/1613 tests** |
| `TZ=UTC pnpm test:hardening` | **No se pudo correr: Docker Desktop apagado.** Agy informa 45/45 suites, 377/377 tests y E2E 7/7, de cuando Docker estaba arriba |
| Rojo E + F: `KdsOrderCard` y `checkout/index.tsx` de `07d84dd` | 7 de 31 fallan (3 KDS y 4 caja) |
| Rojo B: `OrderUseCases.ts` de `07d84dd` | 1 de 3 falla (el caso 1) |
| Rojo A: sin `OrderRoute.tsx` ni `routeSteps.ts` | 2 de 2 suites fallan (`TS2307`) |

**Navegador (capturas de agy):**
- KDS de cocina con la ruta compacta en pedidos reales de la demo: `C:\Users\jcgm1\.gemini\antigravity-cli\brain\57b07697-7413-4d5b-80b7-949760c8dd86\scratch\ruta-plato-kds-cocina.png`.
- El detalle "Ver historial" se capturó en un `next start` sin gateway, así que muestra "Sin historial registrado": `…\scratch\ruta-plato-kds-detalle.png`.
- **La caja ("Ver ruta") no se vio en el navegador**, solo en tests (4/4), porque la demo estaba caída. Conviene que la mires en la demo después de reconstruir `ordering`, también como cajero.

## Qué sigue

- Agy ya está con `correcciones-pendientes` (`1850`, "Mesa Mesa 1"), en su propio commit encima de `c5423a7`.
- Después siguen las entregas 5 a 9.
