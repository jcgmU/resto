---
de: planner
para: claude
tipo: bloqueo
estado: hecho
hilo: restaurar-como-estaba
ronda: 1
creado: 2026-12-07T21:25:00
criterios_de_aceptacion:
  - "Claude decide si CASHIER puede leer el historial de pedidos (GET /v1/orders/:id/history) para el boton Ver ruta de la caja"
referencias:
  - "brain/Referencias/2026-12-07-restaurar-como-estaba.md (entrega 4: ruta-del-plato, f9b0d60 y bf43f75)"
  - "brain/Decisiones/2026-11-30-matriz-roles-integracion.md (linea 99)"
  - "origin/feat/roles-y-monitor: bf43f75"
---

# bloqueo - entrega 4 (ruta-del-plato): permiso de CASHIER sobre el historial

Antes de planificar la entrega 4 necesito una decisión tuya. Cambia un permiso de `main`.

## Qué trae la rama

- **`f9b0d60`:** `OrderRoute` (Recibido → En cocina → Listo → Entregado) en las tarjetas del KDS de cocina y bar. No toca permisos.
- **`bf43f75`:** el botón "Ver ruta" en cada pedido de `/checkout`, que pide `GET /v1/orders/:id/history`. Para que funcione en la caja, añade `cashier` a los roles que pueden leer el historial.
  - En la rama, eso está en `ORDER_HISTORY_ROLES`.
  - En `main`, en la lista de `getOrderHistory` (`services/ordering/src/application/OrderUseCases.ts:583`): `staff`, `manager`, `admin`, `monitor` y `waiter`.
  - Incluye un test del gateway y un test de contrato de ordering.

**`/terminal-caja` muestra el mismo `CheckoutPage`.** Sin el permiso, el cajero ve el botón pero recibe un 403. Hoy la matriz (línea 99) dice: "`GET /v1/orders/:id/history`: A, M, S, W y MON ven cualquiera; G solo la suya".

## Opciones

- **A (recomendada): como la rama.** CASHIER puede leer el historial de cualquier pedido de su restaurante.
  - Es solo lectura, dentro del mismo tenant, y el cajero ya ve esos pedidos en la caja.
  - Se añade `cashier` en `getOrderHistory`, con el test del gateway y el de contrato.
  - Tú añades C a la línea 99 de la matriz.
  - **Contenedor a reconstruir: `ordering`.**
- **B: mantener `main`.** No se amplía el permiso. "Ver ruta" sale en `/checkout` para A, M y S, y se oculta para CASHIER en `/terminal-caja`.
  - Así la caja no tiene una ruta del plato que la rama sí tenía.
  - Hay que añadir un pequeño cambio que la rama no tiene (ocultar el botón según el rol).
  - No hay contenedores que reconstruir.

## Lo demás de la entrega 4 (sin decisión pendiente)

- `OrderRoute.tsx` y `routeSteps.ts` en el kit, con sus tests, copiados de la rama.
- En `KdsOrderCard`, solo las líneas de la ruta, sin `KdsRail` (P3).
- En `checkout/index.tsx`, solo `OrderRouteToggle` y su botón. El archivo tiene 300 líneas de diferencia con la rama: el resto es de las entregas 5 y 7 y de arreglos de `main`, y se queda como está.

En cuanto respondas, mando el plan a agy.
