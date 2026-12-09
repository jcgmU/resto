# Matriz de roles por ruta: main vs wip, y propuesta reconciliada

- Fecha: 2026-11-30. Análisis de solo lectura desde el worktree `C:/Users/jcgm1/Projects/resto-inv` (merge `--no-commit` de `origin/main` sobre `7334372` en curso; no se tocó).
- Versiones: base `a2c0f09`; main `origin/main` (`fe0606a`); wip `7334372`. Lectura con `git show <rev>:<ruta>`.
- Abreviaturas de roles: A=ADMIN, M=MANAGER, S=STAFF, W=WAITER, C=CASHIER, MON=MONITOR, CU=CUSTOMER, G=guest (JWT de mesa con `sessionId`, `role:'guest'`), `*`=cualquier JWT válido.

## 0. Roles confirmados en el código

| Fuente | main | wip |
|---|---|---|
| `services/identity/prisma/schema.prisma` `enum Role` | ADMIN, MANAGER, STAFF, CUSTOMER | ADMIN, MANAGER, STAFF, CUSTOMER, **WAITER, MONITOR, CASHIER** |
| `enum UserStatus` | ACTIVE, INVITED, SUSPENDED, **DISABLED** (migración `20261026200000_add_disabled_user_status`) | ACTIVE, INVITED, SUSPENDED |
| `User.monitorKind` | no existe | `String?` (`kitchen`\|`bar`, validado en `InviteUser`) |
| `packages/shared-types/src/identity/dtos.ts` `UserRole` | 4 roles | 7 roles + `MonitorKind`, `OperatingMode`, `InvoiceMode`, `displayName` en claims |
| `shared-types` `InviteUserUseCase` | `role: 'MANAGER'\|'STAFF'`, `password?`; nuevos `CreateTeamMemberUseCase`, `ChangePasswordUseCase` | `InviteUserInput` con `role: UserRole`, `monitorKind?` |
| Migraciones | `init_identity` + `add_disabled_user_status` | `tenant_settings`, `add_waiter_monitor_roles`, `add_cashier_monitor_kind_invoice_mode` |

El enum de wip es superconjunto del de main en roles. `DISABLED` sólo está en main. La reconciliación necesita ambos: 7 roles y `DISABLED`.

## 1. Modelo de confianza (afecta a todas las tablas)

| Aspecto | main | wip | Propuesta |
|---|---|---|---|
| Gateway: cabeceras de identidad inyectadas por el cliente | **Las elimina** (`x-user-id`, `x-tenant-id`, `x-user-role`, `x-role`, `x-session-id`, `x-table-id`) y las rehace desde el JWT (`httpProxy.ts`) | No las elimina. Sólo sobreescribe las que el JWT trae. Añade `x-internal-token` | **Las dos cosas**: limpiar cabeceras (main) y añadir `x-internal-token` (wip) |
| Rol de guest en gateway | Normaliza a `'GUEST'` (mayúsculas) si hay `sessionId` (`middleware/auth.ts`) | Pasa el rol del JWT (`'guest'`) | Mantener la normalización, pero todos los servicios deben comparar sin distinguir mayúsculas (ver H1) |
| Servicios: autenticación interna | No hay. Los servicios confían en `x-user-role` | `internalAuth.middleware.ts` en identity, catalog, session y ordering (`x-internal-token`, fail-closed en producción) | Mantener wip |
| Catalog: origen del rol | Sólo el JWT verificado (`context.ts`). `x-user-role` crudo nunca da un rol privilegiado | `x-user-role` crudo (`context.ts:13`) | Mantener main (más estricto) + token interno de wip |
| Ordering: origen de la sesión | Sólo `x-session-id` del gateway (sale del JWT) | `requireGatewayIdentity` verifica el `Authorization`. Staff (A/M/S/W) puede fijar sesión por `x-session-id` o `body.sessionId`. Anti-spoof sólo si el JWT trae `sessionId` | Mantener wip, cerrando H2. La terminal de mesero también manda `body.sessionId`, así que limpiar `x-session-id` en el gateway no la rompe |
| Session: `requireStaffRole` | Sólo `x-user-role`. Por defecto `[S,M,A]` | Fallback al JWT del `Authorization`. Por defecto `[S,M,A,W]` | wip |

## 2. Gateway + Identity

Las rutas están en `services/gateway/src/routes/routeTable.ts`. La autorización de identity está en `services/identity/src/app.ts` y en sus casos de uso.

| Ruta/operación | main | wip | Propuesta reconciliada | Nota |
|---|---|---|---|---|
| `POST /v1/auth/register\|login\|refresh` | pública | pública | pública | igual |
| Login/refresh según estado del usuario | bloquea si `status !== 'ACTIVE'` (`Login.ts:48`, `RefreshSession.ts:33`) | sin chequeo de estado | **main** | regla de main que endurece. Necesaria para que `DISABLED` sirva |
| `POST /v1/auth/logout` | `*` | `*` | `*` | igual |
| `POST /v1/auth/change-password` | `*` (propio, por `x-user-id`) | no existe | `*` menos G | sólo main |
| `GET /v1/identity/me` | `*` | `*` | `*` | igual |
| `GET /v1/identity/users` | **A** (gateway + servicio; el test 24b exige MANAGER→403) | **A, M** (gateway + servicio; `dashboard/page.tsx:259` lo usa para listar meseros) | **A, M** (lectura) | **CONFLICTO REAL → D-R2** |
| `POST /v1/identity/users` (crear) | A. Roles destino: **MANAGER\|STAFF**. Contraseña obligatoria (≥8). `ACTIVE` | A. Roles destino: **ADMIN, MANAGER, STAFF, WAITER, MONITOR(+monitorKind), CASHIER**. Sin contraseña queda `INVITED` con `pending_invitation_hash` (no puede entrar) | A. Destinos: M, W, C, MON(+kind), S (¿y A? → D-R4). Contraseña siempre obligatoria → `ACTIVE` | conflicto en destinos (D-R4) y en la invitación sin contraseña (D-R11) |
| `PATCH /v1/identity/users/:id` (rol, nombre) | A. Roles: MANAGER\|STAFF. No puede cambiar su propio rol (`ManageTeam.ts:37`) | no existe (el gateway tiene `ALL /:id` sólo para A, pero no hay handler: 404) | A. Roles ampliados a los de wip. `monitorKind` obligatorio si MON | sólo main. Hay que ampliarlo |
| `POST /v1/identity/users/:id/disable` / `enable` | A. No puede deshabilitarse a sí mismo. Revoca refresh tokens | no existe | A | sólo main |
| `POST /v1/identity/users/:id/reset-password` | A | no existe | A | sólo main |
| `GET /v1/tenant/settings` | no existe | `*`. A/M/S/W/C reciben todo. G, MON y CU sólo reciben `operatingMode` | `*`. **Añadir MON al conjunto completo** (H7) | sólo wip |
| `PATCH /v1/tenant/settings` | no existe | A, M | A, M | sólo wip |

## 3. Catalog

Fuentes: `services/catalog/src/interfaces/graphql/resolvers.ts`, `authz.ts` (wip) y `context.ts`.

| Ruta/operación | main | wip | Propuesta | Nota |
|---|---|---|---|---|
| `/v1/graphql` (gateway) | `*` | `*` | `*` | igual |
| Query `categories`, `products` | `*` incl. G | `*` incl. G | `*` | igual. La PWA las usa |
| Query `category(id)`, `product(id)`, `modifierGroups` | **G → FORBIDDEN** (`assertNotGuest`) | `*` incl. G | **main** | regla de main que endurece. La PWA de wip no usa estas queries de nivel superior: sólo campos anidados de `products` (`client-pwa/src/lib/api.ts:180`) → D-R9 |
| 14 mutaciones (categorías, productos, modificadores, `setProductAvailability`) | A, M (`assertAdminOrManager`) | A, M (`requireRole`) | A, M | mismo resultado. Cambia el origen del rol: main usa el JWT y wip la cabecera (sección 1) |
| `POST /v1/uploads` | no existe | A, M (gateway + `uploads.routes.ts:88` por cabecera) | A, M, idealmente con el mismo criterio de JWT verificado | sólo wip |
| `GET /uploads/:file`, `/v1/uploads/:file` | no existe | pública | pública | sólo wip |

## 4. Session

Fuentes: `services/session/src/interfaces/http/{tables,sessions,zones,reservations}.routes.ts` y la gateway. Formato: "gw / svc" cuando difieren.

| Ruta/operación | main | wip | Propuesta | Nota |
|---|---|---|---|---|
| `POST /v1/sessions/open` (QR) | pública | pública | pública | igual |
| `POST /v1/sessions/staff-open` | no existe | A, M, S, W | A, M, S, W | sólo wip (ADR mesero-sin-qr) |
| `GET /v1/sessions/:id` | gw `*`. svc: S/M/A ven cualquiera, el resto como guest | gw `*`. svc: S/M/A/**W/C** ven cualquiera | wip | amplía |
| `GET /v1/sessions` | S, M, A | A, M, S, **W, C** | wip | amplía (ADR caja punto 2) |
| `PATCH\|POST /v1/sessions/:id/close` | S, M, A | A, M, S, **W, C** | wip | amplía (ADR caja punto 4) |
| `POST /v1/sessions/:id/bill-request` | no existe | `*` | `*` | sólo wip |
| `POST /v1/sessions/:id/bill-reopen` | no existe | **gw A,M,S,W / svc S,M,A** → W recibe 403 en el servicio | **S, M, A** (quitar W de la gateway) | incoherencia interna de wip → D-R6 |
| `POST /v1/sessions/:id/move`, `/sessions/move` | no existe | A, M, S, W, **C** | A, M, S, W (¿C? → D-R7) | el ADR de caja no lista "mover mesa" y dice "en ninguna más" |
| `GET /v1/tables` | S, M, A | gw A,M,S,W,C / svc + **MON** | A, M, S, W, C (quitar MON del servicio) | incoherencia interna de wip (D-R8) |
| `POST /v1/tables` | A, M | A, M | A, M | igual |
| `PATCH /v1/tables/:tableId` | A, M | A, M | A, M | igual |
| `DELETE /v1/tables/:tableId` | no existe (usa lote) | A, M | A, M | sólo wip |
| `POST /v1/tables/batch`, `PATCH /v1/tables/batch`, `POST /v1/tables/batch/delete` | A, M (deben ir antes de `/:tableId`, test 33) | no existe | A, M | sólo main |
| `GET /v1/tables/:tableId/qr` | S, M, A | A, M, S, **W** | wip | amplía |
| `POST /v1/tables/:tableId/qr/rotate` (atómica en main) | A, M | A, M | A, M | igual |
| `GET /v1/zones` | no existe | A, M, S, W, C | igual | sólo wip (C: lectura, inocuo) |
| `POST\|PATCH\|DELETE /v1/zones[/:id]` | no existe | A, M | A, M | sólo wip |
| `GET\|POST /v1/reservations`, `PATCH /:id`, `PATCH /:id/cancel`, `POST /:id/seat` | no existe | **gw A,M,S,W / svc S,M,A** → W recibe 403 | **S, M, A** (quitar W de la gateway), salvo que se decida otra cosa | incoherencia interna de wip → D-R6. Ninguna terminal de mesero llama a reservas. Sólo `/meseros` del panel |

## 5. Ordering

Fuentes: `services/ordering/src/interfaces/http/{cart,orders,checkout,serviceCalls}.routes.ts`, `requireGatewayIdentity.ts` y los casos de uso.

| Ruta/operación | main | wip | Propuesta | Nota |
|---|---|---|---|---|
| `/v1/cart*` (GET, items POST/PATCH/DELETE, confirm) | gw `*`. svc: sólo con `sessionId` del JWT → en la práctica sólo G | gw `*`. svc: G sobre su sesión. A/M/S/W sobre cualquier sesión con `body.sessionId`/`x-session-id` (comanda). **C/MON/CU también, si su JWT no trae sessionId** (H2) | G sobre su sesión. A, M, S, W con sesión explícita. **C, MON, CU → 403** | contradice el ADR de caja ("ni carrito") → H2 |
| `cart/confirm` `estimatedMinutes` | n/a | sólo lo acepta de S/M/A/W | wip | sólo wip |
| `POST /v1/orders/confirm` | G (alias de confirm en el servicio. La gateway lo cubre por `ALL /v1/orders/:id`) | no existe | main | sólo main |
| `GET /v1/orders` | S, M, A ven el tenant. El resto ve su sesión | S, M, A, **MON, W** ven el tenant | wip | amplía |
| `GET /v1/orders/:id` | `*`. Un guest no ve órdenes de otra sesión si `role === 'guest'` | igual | igual, **comparando sin distinguir mayúsculas** | **H1: main rompe este chequeo con `GUEST`** |
| `GET /v1/orders/:id/history` | no existe | `*`. S, M, A, MON, W ven cualquiera. El resto sólo su sesión | wip | sólo wip |
| `PATCH /v1/orders/:id/status` | S, M, A. **S no puede poner CANCELLED** | A, M, S, **W, MON**. **CANCELLED permitido a todos** | A, M, S, W, MON. **CANCELLED sólo A, M** | **comportamiento distinto para S (main lo endurece)** → D-R5 |
| `PATCH /v1/orders/:id/delay` | no existe | A, M, S, W, MON | igual | sólo wip |
| `PATCH /v1/orders/:id/cancel` (y `POST` en el servicio de main) | A, M | A, M | A, M | igual |
| `POST /v1/service-calls` | `*` | `*` | `*` | igual |
| `GET /v1/service-calls`, `PATCH /:id/resolve` | S, M, A | A, M, S, **W, MON, C** | wip | amplía (ADR caja punto 5). MON: D-R8 |
| `GET /v1/checkout/:sessionId` | S, M, A | A, M, S, **W, C** | wip | amplía |
| `POST /v1/checkout/confirm` | S, M, A. Cobra aunque haya órdenes sin entregar | A, M, S, **W, C**. **409 `ORDERS_NOT_DELIVERED`** si hay PLACED/IN_KITCHEN/READY. `closePendingOrders:true` **sólo A/M** (si no, 403) (`ConfirmCheckout.ts:85-99`) | wip (ADR D2) + candado transaccional de main | sólo wip tiene D2. main tiene la concurrencia de sesión pagada. Hay que fusionar las dos en `ConfirmCheckout.ts` |
| `POST /v1/checkout/:sessionId/retry-invoice` | no existe | A, M, S, W, C | wip | sólo wip |

## 6. Admin dashboard (gating en cliente)

| Ruta/aspecto | main | wip | Propuesta | Nota |
|---|---|---|---|---|
| De dónde sale el rol | `src/lib/auth.ts`: decodifica el JWT. Sólo reconoce A/M/S. **Un rol desconocido devuelve `null` y se permite todo** | `localStorage.resto_user`. Si falta, se permite el panel | `lib/auth.ts` (JWT) ampliado a los 7 roles y **denegado por defecto** para roles desconocidos (H4) | |
| Redirección tras login | todos → `/menu` (STAFF aterriza en "Sin permiso") | W→`/terminal-mesero`, C→`/terminal-caja`, MON→`/monitor`, S→`/kds`, resto→`/menu` | wip | |
| `/dashboard` | A, M (**S → "Sin permiso"**, test `panel.layout` l.157) | A, M, **S** (test U7 l.249) | **A, M, S**. Las acciones admin se ocultan para S | **CONFLICTO REAL** → D-R1 |
| `/mesas` | A, M, S (página propia con lotes) | redirige a `/dashboard` | según el diseño fusionado. Si Mesas vive en Dashboard, S necesita `/dashboard` | depende de D-R1 |
| `/menu` | A, M | A, M | A, M | igual |
| `/kds` | A, M, S | A, M, S | A, M, S | igual |
| `/checkout` | A, M, S | A, M, S (override D2 sólo A/M en la UI) | igual | igual |
| `/pagos` | A, M | A, M, S (sin gating) | A, M | regla de main que endurece |
| `/ajustes` | A, M, S. Pestañas: A = Equipo + Seguridad. M y S = sólo Seguridad (cambiar su contraseña) | A, M (S redirige a `/kds`). Contenido: ajustes del tenant + alta de empleados (M ve el formulario, pero el `POST` le da 403) | A: Equipo + Ajustes + Seguridad. M: Ajustes + Seguridad. S: sólo Seguridad | **CONFLICTO REAL** → D-R1/D-R3 |
| `/meseros` (panel) | no existe | A, M, S | A, M, S | sólo wip |
| `/terminal-mesero`, `/terminal-caja`, `/monitor` | no existe | cualquier usuario autenticado (`TerminalShell` no filtra por rol). El panel expulsa a W/C/MON hacia su terminal | cada terminal para su rol + A/M | H5 |
| Barra lateral de S | KDS, Mesas, Checkout | Dashboard, KDS, Meseros, Checkout | Dashboard (Mesas), KDS, Meseros, Checkout (+ Ajustes > Seguridad) | D-R1 |

## 7. Comportamientos DISTINTOS para el mismo rol (decisiones potenciales del usuario)

| # | Decisión | main | wip | Propuesta por defecto | Por qué |
|---|---|---|---|---|---|
| **D-R1** | Alcance de **STAFF** en el panel | KDS, Mesas, Checkout, Ajustes>Seguridad. Sin Dashboard ni Pagos | Dashboard, KDS, Meseros, Checkout, Pagos. Sin Menú ni Ajustes | Dashboard(+Mesas), KDS, Meseros, Checkout, Ajustes>Seguridad. Sin Menú ni Pagos | wip metió Mesas dentro de Dashboard, y main ya dejaba a S ver Mesas. La pestaña Seguridad de main es la única forma de cambiar la propia contraseña. Pagos sigue siendo un tema de gerencia |
| D-R1b | ¿STAFF sigue siendo un rol que se crea? | Sí (uno de los 2 roles que se pueden crear) | No se ofrece en la UI (W/C/MON lo sustituyen), pero existe en el enum y en la API | Mantenerlo en enum y API por compatibilidad. Ofrecerlo en la UI sólo si el usuario lo quiere | En wip el perfil operativo real lo cubren W, C y MON |
| **D-R2** | ¿MANAGER puede listar el equipo (`GET /identity/users`)? | No (test 24b) | Sí (el dashboard lista meseros para asignarlos) | **Sí, sólo lectura.** Las mutaciones siguen siendo sólo A | Sin esto, la asignación de mesero en el Dashboard falla en silencio para M |
| **D-R3** | ¿Quién gestiona el equipo (crear, cambiar rol, deshabilitar, resetear)? | Sólo A | Sólo A en el backend, pero la UI muestra el formulario a M (le da 403) | **Sólo A.** Ocultar el formulario a M | Los dos backends ya coinciden |
| **D-R4** | ¿Un ADMIN puede crear otro ADMIN? | No (sólo MANAGER/STAFF) | Sí (opción "Administrador" en Ajustes) | Permitirlo, con las guardas de main (no cambiarse el propio rol ni deshabilitarse) | Es una función explícita de wip. Las guardas de main evitan que el tenant se quede sin admin |
| **D-R5** | ¿Quién puede poner una orden en **CANCELLED** desde `PATCH /orders/:id/status`? | A, M (S → 403) | A, M, S, W, MON | **Sólo A, M**, en línea con `/cancel` y con D2 | Coherente con el ADR D2 (cerrar pedidos es cosa de quien tiene autoridad). Si no, el 403 de `/cancel` se salta |
| D-R6 | ¿WAITER en `bill-reopen` y en reservas? | n/a | La gateway sí, el servicio no (en la práctica, 403) | **No** (alinear la gateway con el servicio) | Es el comportamiento real que se validó. El ADR de caja reserva `bill-reopen` a S/M/A. La terminal de mesero no usa ninguna de las dos |
| D-R7 | ¿CASHIER puede mover sesiones de mesa? | n/a | Sí | **No**, salvo que el usuario lo pida | El ADR de caja dice "solo puede" sus 5 puntos y "en ninguna más" |
| D-R8 | ¿MONITOR ve mesas y resuelve llamadas? | n/a | Mesas: el servicio sí, la gateway no. Llamadas: sí | Mesas: no. Llamadas: sí | Basta con no romper el KDS |
| D-R9 | ¿El guest puede consultar `category(id)`, `product(id)` y `modifierGroups`? | No | Sí | **No** (main) | La PWA no lo necesita, y así se reduce la superficie |
| D-R11 | Alta de empleado sin contraseña (`INVITED`) | No: la contraseña es obligatoria | Sí, pero queda inutilizable (`pending_invitation_hash`) | **Contraseña obligatoria** | No existe flujo de invitación. Con el bloqueo de main a todo lo que no sea `ACTIVE`, quedaría muerto |

## 8. Hallazgos colaterales (no son decisiones: hay que corregirlos al fusionar)

- **H1 (main, seguridad):** la gateway normaliza el guest a `x-user-role: GUEST`, pero `OrderUseCases.getOrder` compara `input.requester.role === 'guest'` (`services/ordering/src/application/OrderUseCases.ts:404` en main, `:252` en wip). Con main, un guest puede leer `GET /v1/orders/:id` de otra mesa del mismo tenant. Pendiente de confirmar con un test. Arreglo: comparar sin distinguir mayúsculas o normalizar en `requireGatewayIdentity`.
- **H2 (wip, seguridad, contra el ADR de caja):** en `requireGatewayIdentity` (wip), un JWT sin `sessionId` y no-staff (C, MON, CU) acepta un `sessionId` explícito por cabecera o body. Así puede operar el carrito de cualquier sesión del tenant. Además, `GET /v1/orders` como no-staff lista las órdenes de esa sesión. Arreglo: sólo A/M/S/W pueden fijar sesión explícita. Los demás reciben 403.
- **H3 (wip):** S, W y MON pueden cancelar por `/status`. Se cierra con D-R5.
- **H4 (main):** `lib/auth.ts#getUserRole` devuelve `null` para W/C/MON y `isRouteAllowedForRole(null)` devuelve `true`. Tras el merge, estos roles verían todo el panel en el cliente. Hay que ampliarlo y denegar por defecto.
- **H5 (wip):** `TerminalShell.tsx` no filtra por rol: cualquier usuario autenticado abre cualquier terminal.
- **H6 (wip):** la gateway y el servicio no coinciden en reservas (W), `bill-reopen` (W) y `GET /tables` (MON). Los tests de gateway usan nock y no lo detectan.
- **H7 (wip):** MON reutiliza `KdsPage`, que lee `estimatedPrepMinutes` de `/v1/tenant/settings`. Pero identity no incluye a MON en `isStaff` (`app.ts:262`), así que el monitor usa un SLA por defecto.
- **H8 (merge):** `ManageTeam` (main) y su UI de Equipo sólo conocen MANAGER/STAFF. Hay que ampliarlos a W/C/MON y a `monitorKind`. Los `UserRole` del admin (`lib/auth.ts`, `ajustes/page.tsx`) también.

## 9. Tests de matriz de autorización

### main
- `services/gateway/test/gateway.test.ts`: 24b (`GET /identity/users`: M→403, A→200; **choca con wip**), 24c y 24e (cabeceras falsificadas, guest→`GUEST`), 24d (change-password), 33-37 (orden de `/tables/batch*` antes de `:tableId`).
- `services/catalog/test/integration/authorization.graphql.test.ts` y `services/catalog/test-real/authorization.test.ts`: rol sólo desde el JWT, `x-user-role`/`x-role` crudos rechazados, matriz de mutaciones por rol, guest.
- `services/identity/test/unit/manageTeam.test.ts`, `services/identity/test/unit/login_status_atomic.test.ts`, `services/identity/test/integration/identity.test.ts`.
- `services/ordering/test/integration/paid_session_and_cancellation.test.ts`: S→403 al cancelar por `/status` y por `POST /cancel`.
- `services/session/test/integration/tables_batch.test.ts`: S→403 en mutaciones, 200 en `GET /tables`.
- `apps/admin-dashboard/test/panel.layout.test.tsx` (barra de S, S en `/dashboard` → "Sin permiso"; **choca con wip**), `ajustes.team.test.tsx`, `api.team.test.ts`.

### wip
- `services/gateway/test/cashier.authz.contract.test.ts`: matriz de CASHIER permitido/denegado, según el ADR.
- `services/gateway/test/gateway.test.ts`: bloque "FASE B Routes & Role Wiring (V20)" (settings, zonas, reservas, uploads, historial y demora, staff-open, bill-request, bill-reopen) y el test 30 (`x-internal-token`).
- `services/catalog/test/contract/authz.contract.test.ts`: **usa `x-user-role` crudo para A/M. Con el `context.ts` de main fallará y hay que firmar JWTs**. También `internal-auth.contract.test.ts` y `uploads.contract.test.ts`.
- `services/identity/test/integration/internal-auth.test.ts`, `services/identity/test/contract/tenant-settings.contract.test.ts`.
- `services/ordering/test/contract/checkout_pending.contract.test.ts` (D2: cashier y staff→403 con `closePendingOrders`, manager→201), `session_guards.contract.test.ts`, `waiter-mode-ordering.contract.test.ts`, `order_history_sla.contract.test.ts`, `test/integration/internal-auth.test.ts`, `test/unit/checkout_pending.test.ts`.
- `services/session/test/contract/waiter-mode.contract.test.ts`, `move_table.contract.test.ts`, `zones-reservations.contract.test.ts`, `session_status_transitions.contract.test.ts`, `test/integration/internal-auth.test.ts`.
- `apps/admin-dashboard/test/gating.test.tsx` (redirecciones W/C/MON), `panel.layout.test.tsx` (U3/U7 de STAFF; **choca con main**), `panel.routes.test.tsx`, `checkout.flow.test.tsx` (D2.1/D2.2 del override), `terminal.waiter.test.tsx`.

### Qué fusionar o ajustar
1. **Gateway:** conservar los dos `gateway.test.ts` (los bloques no se solapan). Cambiar 24b según D-R2. Ajustar los tests de V20 de bill-reopen y reservas para W según D-R6. Mantener `cashier.authz.contract.test.ts` y, según D-R7, añadir el caso `move` → 403. Recomendado: generalizarlo a una matriz tabular ruta × {A, M, S, W, C, MON, CU, G} que **no use nock para la decisión del servicio**, porque así se cuelan casos como H6.
2. **Catalog:** quedarse con los dos. Pasar `authz.contract.test.ts` a JWT firmado para A/M y mantener los rechazos de cabeceras crudas de main.
3. **Ordering:** mantener `paid_session_and_cancellation` (ampliar el CANCELLED por `/status` a W/MON, D-R5) y `checkout_pending`. Añadir tests de H1 (guest `GUEST` leyendo una orden ajena) y de H2 (C/MON con `body.sessionId` → 403).
4. **Session:** mantener `tables_batch` (añadir W/C → 403 en el lote) y los contratos de wip.
5. **Identity:** `manageTeam.test.ts` ampliado a los roles de wip y a `monitorKind`. `login_status_atomic` (DISABLED) más el `internal-auth` de wip.
6. **Admin:** reescribir `panel.layout.test.tsx` con la matriz que salga de D-R1. Mantener `gating.test.tsx` y añadir el gating de `TerminalShell` (H5) y de `lib/auth.ts` con roles nuevos y desconocidos (H4).
