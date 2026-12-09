# Matriz de roles por ruta — rama `integracion/main-wip`

- **Fecha:** 2026-11-30
- **Estado:** Aprobada. El usuario respondió "todas recomendadas" al bloqueo Q1-Q12 (`brain/Handoffs/2026-11-30-1402-claude-a-planner.md`).
- **ADR padre:** `brain/Decisiones/2026-11-30-integracion-main-wip.md`
- **Fuente del análisis:** `brain/Referencias/2026-11-30-integracion-main-wip/inv-roles.md`, que contiene la comparación main frente a wip ruta por ruta.
- **Fuente de verdad para los tests:** cada fila de esta matriz es un caso del test de matriz real (U13) y debe dar exactamente el resultado indicado, sin nock en la decisión del servicio. La gateway y el servicio deben coincidir: si la gateway deja pasar a un rol, el servicio también lo admite, y al revés.

## Roles

| Abrev. | Rol | Notas |
|---|---|---|
| A | ADMIN | |
| M | MANAGER | |
| S | STAFF | Rol heredado: sigue en el enum y la API, pero **no se crea desde la UI** (Q5) |
| W | WAITER | |
| C | CASHIER | Perfil definido en el ADR `2026-10-21-perfil-caja-permisos.md`, que sigue vigente |
| MON | MONITOR | `monitorKind` = `kitchen` o `bar` |
| CU | CUSTOMER | Sin uso operativo: se deniega todo lo que no sea público |
| G | guest | JWT de mesa con `sessionId`. La gateway lo normaliza a `GUEST`; **todos los servicios comparan el rol sin distinguir mayúsculas** (H1) |
| `*` | cualquier JWT válido | |

`UserStatus` = `ACTIVE | INVITED | SUSPENDED | DISABLED`. Login y refresh exigen `ACTIVE`. Desactivar a un usuario revoca todos sus refresh tokens.

## Modelo de confianza

1. La gateway **borra** las cabeceras de identidad que mande el cliente (`x-user-id`, `x-tenant-id`, `x-user-role`, `x-role`, `x-session-id`, `x-table-id` y `x-internal-token`), las reinyecta desde el JWT verificado y añade `x-internal-token`.
2. Cada servicio exige un `x-internal-token` válido (`internalAuth`): fail-closed en producción y con escape dev si `NODE_ENV != production`.
3. Catalog obtiene el rol privilegiado de un JWT verificado (`JWT_SECRET`) **o** de `x-user-role`, pero esto último solo si llega con un `x-internal-token` válido. Un `x-user-role` sin token interno solo puede degradar a guest.
4. Ordering: solo A, M, S y W pueden fijar una sesión explícita (`x-session-id` o `body.sessionId`). C, MON y CU que lo intenten reciben 403 (H2). El guest solo opera sobre el `sessionId` de su JWT.

## Identity (vía gateway)

| Ruta | Permitido | Regla |
|---|---|---|
| `POST /v1/auth/register`, `login`, `refresh` | público | login y refresh solo con usuario `ACTIVE` |
| `POST /v1/auth/logout` | `*` | |
| `POST /v1/auth/change-password` | `*` menos G | solo la contraseña propia; mínimo 8 caracteres |
| `GET /v1/identity/me` | `*` | |
| `GET /v1/identity/users` | A, M | M solo lee |
| `POST /v1/identity/users` | A | ver reglas de alta más abajo |
| `PATCH /v1/identity/users/:id` (rol, nombre, `monitorKind`) | A | el rol destino no puede ser ADMIN; no se puede cambiar el rol propio; `monitorKind` es obligatorio si el rol es MON |
| `POST /v1/identity/users/:id/disable` y `/enable` | A | nadie puede desactivarse a sí mismo; `disable` revoca los refresh tokens |
| `POST /v1/identity/users/:id/reset-password` | A | revoca los refresh tokens |
| `GET /v1/tenant/settings` | `*` | A, M, S, W, C **y MON** reciben la configuración completa (H7); G y CU solo reciben `operatingMode` |
| `PATCH /v1/tenant/settings` (incluye la facturación DIAN) | A, M | |

**Reglas de alta de usuario** (Q6), para `POST /v1/identity/users`:
- Roles destino permitidos: M, W, C, MON (con `monitorKind`) y S. S se admite solo por API, para mantener la compatibilidad; la UI no lo ofrece.
- **ADMIN no es un rol destino válido** y devuelve 400.
- La contraseña es obligatoria, de 8 caracteres o más, y el usuario se crea en `ACTIVE`. Ya no existe la invitación `INVITED` sin contraseña.
- El email es único a nivel global.

## Catalog (`/v1/graphql`, `/v1/uploads`)

| Operación | Permitido |
|---|---|
| Queries `categories` y `products`, con sus campos anidados | `*` incluido G |
| Queries `category(id)`, `product(id)` y `modifierGroups` | `*` menos G (G recibe FORBIDDEN) |
| Las 14 mutaciones (categorías, productos, modificadores, disponibilidad y `destination`) | A, M |
| `POST /v1/uploads` | A, M |
| `GET /uploads/:file` | público |

## Session

| Ruta | Permitido | Regla |
|---|---|---|
| `POST /v1/sessions/open` (QR) | público | da `QR_DISABLED` en modo `waiter_only` y `TABLE_RESERVED` dentro de la ventana de una reserva |
| `POST /v1/sessions/staff-open` | A, M, S, W | |
| `GET /v1/sessions/:id` | `*` | A, M, S, W y C ven cualquier sesión; el resto solo la suya |
| `GET /v1/sessions` | A, M, S, W, C | |
| `PATCH` y `POST /v1/sessions/:id/close` | A, M, S, W, C | |
| `POST /v1/sessions/:id/bill-request` | `*` | el guest solo sobre su propia sesión |
| `POST /v1/sessions/:id/bill-reopen` | A, M, S | W ya no pasa por la gateway |
| `POST /v1/sessions/:id/move` y `/v1/sessions/move` | A, M, S, W | C ya no puede mover mesas |
| `GET /v1/tables` | A, M, S, W, C, MON | MON recibe solo `tableId` y `label` de cada mesa (D1, aprobada por el usuario el 2026-12-04: `2026-12-04-recuperar-pr3.md`) |
| `POST /v1/tables` | A, M | `zoneId` obligatorio |
| `POST /v1/tables/batch` | A, M | `zoneId` común obligatorio |
| `PATCH /v1/tables/batch` | A, M | las rutas `/batch*` se declaran antes de `/:tableId` |
| `POST /v1/tables/batch/delete` | A, M | borrado lógico; ver la regla 409 más abajo |
| `PATCH /v1/tables/:tableId` | A, M | |
| `DELETE /v1/tables/:tableId` | A, M | equivale a `softDeleteMany([id])`, con la misma regla 409 |
| `GET /v1/tables/:tableId/qr` | A, M, S, W | |
| `POST /v1/tables/:tableId/qr/rotate` | A, M | rotación atómica |
| `GET /v1/zones` | A, M, S, W, C | |
| `POST`, `PATCH` y `DELETE /v1/zones[/:id]` | A, M | |
| `/v1/reservations` (`GET`, `POST`, `PATCH /:id`, `PATCH /:id/cancel`, `POST /:id/seat`) | A, M, S | W ya no pasa por la gateway |

**Regla 409 de borrado de mesa** (Q4), igual para el borrado individual y el de lote: una mesa no se borra si tiene una sesión `active` o `billRequested`, o una reserva vigente. Error `TABLE_HAS_ACTIVE_SESSION` o `TABLE_HAS_ACTIVE_RESERVATION`. En lote, el resultado es parcial por mesa, como en main.

## Ordering

| Ruta | Permitido | Regla |
|---|---|---|
| `/v1/cart*` (GET, ítems y confirm) | G sobre su sesión; A, M, S y W con sesión explícita | C, MON y CU reciben 403 (H2). Solo se admite en sesión `active`; si no, `SESSION_NOT_ORDERABLE` 409. `estimatedMinutes` solo lo aceptan de S, M, A y W |
| `POST /v1/orders/confirm` | G | alias de main |
| `GET /v1/orders` | A, M, S, W y MON ven el tenant; G ve su sesión | C y CU reciben 403 |
| `GET /v1/orders/:id` | `*` | G solo ve las órdenes de su sesión, comparando el rol sin distinguir mayúsculas (H1) |
| `GET /v1/orders/:id/history` | `*` | A, M, S, W, MON y C (2026-12-07, como la rama) ven cualquiera de su tenant; G solo la suya |
| `PATCH /v1/orders/:id/status` | A, M, S, W, MON | **`CANCELLED` solo A y M** (Q7); al cancelar, también pasan a `CANCELLED` `kitchenStatus` y `barStatus` |
| `PATCH /v1/orders/:id/delay` | A, M, S, W, MON | |
| `PATCH` y `POST /v1/orders/:id/cancel` | A, M | cancela también los destinos |
| `POST /v1/service-calls` | `*` | |
| `GET /v1/service-calls` y `PATCH /v1/service-calls/:id/resolve` | A, M, S, W, MON, C | |
| `GET /v1/checkout/:sessionId` | A, M, S, W, C | sesión `active` o `billRequested` |
| `POST /v1/checkout/confirm` | A, M, S, W, C | 409 `ORDERS_NOT_DELIVERED` si hay órdenes pendientes; `closePendingOrders: true` solo lo pueden usar A y M (el resto recibe 403). Mesa distinta: `TABLE_MISMATCH` 409. Sesión ya pagada: `SESSION_NOT_ACTIVE` 409 |
| `POST /v1/checkout/:sessionId/retry-invoice` | A, M, S, W, C | |

## Panel admin (`apps/admin-dashboard`)

- **De dónde sale el rol:** del JWT (`lib/auth`), ampliado a los 7 roles. `resto_user` solo se usa para mostrar el nombre.
- **Rol desconocido o ausente:** se deniega. Se redirige a `/login` (H4).
- **Ruta prohibida:** se redirige a la ruta de inicio del rol (patrón de wip). Ya no existe la tarjeta "Sin permiso".

| Ruta | A | M | S | W | C | MON |
|---|---|---|---|---|---|---|
| `/dashboard` ("Resumen y Mesas") | sí, con Zonas y "Gestión en lote" (2026-12-07) | igual que A | sí, sin acciones de gestión | → `/terminal-mesero` | → `/terminal-caja` | → `/monitor` |
| `/mesas/gestion` (2026-12-07) | sí | sí | → `/kds` | → `/terminal-mesero` | → `/terminal-caja` | → `/monitor` |
| `/mesas/espacios` (2026-12-07) | sí | sí | → `/kds` | → `/terminal-mesero` | → `/terminal-caja` | → `/monitor` |
| `/mesas` | → `/dashboard` | → `/dashboard` | → `/dashboard` | → `/terminal-mesero` | → `/terminal-caja` | → `/monitor` |
| `/menu` | sí | sí | → `/kds` | → `/terminal-mesero` | → `/terminal-caja` | → `/monitor` |
| `/kds` | sí | sí | sí | → `/terminal-mesero` | → `/terminal-caja` | → `/monitor` |
| `/meseros` | sí | sí | sí | → `/terminal-mesero` | → `/terminal-caja` | → `/monitor` |
| `/checkout` | sí, con override D2 | sí, con override D2 | sí, sin override | → `/terminal-mesero` | → `/terminal-caja` | → `/monitor` |
| `/pagos` | sí, pero **no aparece en el menú** (Q8) | sí, no aparece en el menú | → `/kds` | → `/terminal-mesero` | → `/terminal-caja` | → `/monitor` |
| `/ajustes` | pestañas Equipo (gestión completa), Facturación, Ajustes del local y Mi contraseña | pestañas Equipo (solo lectura), Facturación, Ajustes del local y Mi contraseña | solo la pestaña Mi contraseña | → `/terminal-mesero` | → `/terminal-caja` | → `/monitor` |
| `/terminal-mesero` | sí | sí | → `/kds` | sí | → `/terminal-caja` | → `/monitor` |
| `/terminal-caja` | sí | sí | → `/kds` | → `/terminal-mesero` | sí | → `/monitor` |
| `/monitor` | sí | sí | → `/kds` | → `/terminal-mesero` | → `/terminal-caja` | sí |

- **Inicio de cada rol** (redirección tras el login): A y M → `/menu` (como hoy); S → `/kds`; W → `/terminal-mesero`; C → `/terminal-caja`; MON → `/monitor`.
- **Menú lateral de S:** Resumen y Mesas, Monitor de Cocina, Terminal de Meseros, Checkout y Ajustes (que solo muestra Mi contraseña).
- **Menú lateral de A y M:** el de wip, sin Pagos.
