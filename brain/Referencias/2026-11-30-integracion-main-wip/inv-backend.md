# Investigación de conflictos de merge (backend): `origin/main` (fe0606a) en `wip/correcciones-qa-y-notas` (7334372)

Base común: `a2c0f09`. Worktree: `C:/Users/jcgm1/Projects/resto-inv` (merge `--no-commit` en curso, sin tocar).
Alcance: `packages/shared-types` y `services/*`. Se revisaron los archivos en conflicto y también los auto-fusionados que tocaron ambas ramas.

Leyenda de naturaleza:
- **T**: conflicto textual trivial (se elige un lado o se unen ambos sin cambiar comportamiento).
- **C**: las dos features conviven; hay que unir ambos lados con cuidado (firmas, wiring).
- **F**: conflicto FUNCIONAL; hay que elegir un comportamiento.
- **S**: conflicto semántico SILENCIOSO: git lo auto-fusionó sin marcadores, pero el resultado está roto o es incoherente.

---

## 0. Hallazgos silenciosos (auto-fusionados SIN marcadores y rotos)

Son lo más peligroso porque no aparecen en `git diff --diff-filter=U`.

| # | Archivo | Problema | Arreglo |
|---|---|---|---|
| S1 | `services/identity/src/infrastructure/security/JwtTokenIssuer.ts` | Importa `hashRefreshToken` desde `./tokenHash` (wip) y además lo **declara** como `export function` (main). Da error de TS: la declaración de import choca con la declaración local. | Dejar una sola implementación (las dos son sha256 hex, idénticas). Recomendado: conservar `tokenHash.ts` (wip) y en `JwtTokenIssuer.ts` hacer `export { hashRefreshToken } from './tokenHash'` para no romper los imports de main. |
| S2 | `services/identity/src/app.ts`, `POST /identity/users` | El literal pasado a `inviteUser.execute({...})` tiene `password:` **duplicado** (main lo añadió en una posición y wip en otra). TS1117. | Dejar una sola clave `password`. |
| S3 | `services/ordering/src/infrastructure/session/HttpSessionServiceAdapter.ts` | Quedaron **dos métodos `getSession`**. El de main tiene timeout y `SessionUnreachableError`, pero no manda `x-internal-token` y envía `x-user-role: service`. El de wip manda `x-internal-token` y `x-user-role: system`, pero no tiene timeout. Es una implementación duplicada (error de TS). | Un solo método: base de main (timeout, errores tipados, devuelve `SessionInfo`) + cabecera `x-internal-token` de wip. Sin el token, el `internalAuthMiddleware` de session devuelve 401 y main lo trata como "unreachable". |
| S4 | `services/identity/test/integration/identity.test.ts` | Contiene a la vez el test 17 de main (`GET /identity/users`: 403 para MANAGER) y el test 16 de wip (200 para MANAGER). Uno de los dos falla siempre. | Depende de la decisión D4. |
| S5 | `services/identity/test/unit/usecases.test.ts` | Mezcla el test 10b/10c de main ("Role must be MANAGER or STAFF", password obligatorio para STAFF) con los 9b/9b2 de wip (WAITER/CASHIER con password; STAFF sin password queda INVITED). Se contradicen. | Depende de la decisión D5. |
| S6 | `services/gateway/src/routes/routeTable.ts` | Al aceptar ambos lados del hunk queda `GET /v1/identity/users` **duplicado**: `['admin']` de main en la línea 19 y `['admin','manager']` de wip. El matching por orden haría ganar al de main sin que se note. | Una sola entrada, según D4. |
| S7 | `packages/shared-types/src/common/errors.ts` | `TABLE_HAS_ACTIVE_SESSION` aparece dos veces en la unión. Es inofensivo para TS. | Limpieza. |
| S8 | `services/catalog/src/generated/client/{edge,index}.js` | Cliente Prisma generado y auto-fusionado línea a línea. No es fiable. | Regenerar con `prisma generate` tras fijar el `schema.prisma`, igual que en identity (que sí está en conflicto). |
| S9 | Prisma `ordering` | Main crea la tabla `cart_reservation_fences` con DDL en tiempo de ejecución (`ensureFenceTable`), no con una migración. Wip añade migraciones a ordering. `prisma migrate dev` verá drift. Riesgo para `checkout_smoke` test 22 (wip: "diff de schema vacío"). | Recomendado: convertir la tabla fence en migración Prisma (o `@@ignore`) durante la integración. |

---

## 1. `packages/shared-types`

### Qué aportó cada rama
- **main** (`fb3ade1`, más el soporte de equipo):
  - `DomainError` con 3er parámetro `details`.
  - Códigos `TABLE_LABEL_TAKEN`, `TABLE_LIMIT_EXCEEDED`, `TABLES_NOT_DELETABLE` y `TABLE_HAS_ACTIVE_SESSION`.
  - `UserStatus` con `DISABLED`; `adminDisplayName` opcional.
  - En `TenantRepository`, `delete?` (compensación del registro).
  - En `UserRepository`, `findWithPasswordById?`; en `RefreshTokenRepository`, `revokeAllForUser?`.
  - Use cases `CreateTeamMember` y `ChangePassword`.
  - `TableDTO.status` pasa a `'active'|'inactive'|'deleted'` y se añade `deletedAt`.
  - En `TableRepository`: `createMany`, `updateMany` y `softDeleteMany`.
- **wip**:
  - Roles `WAITER|MONITOR|CASHIER`; `OperatingMode`, `InvoiceMode`, `MonitorKind` y DTOs de settings.
  - `TenantRepository.updateSettings`; `RefreshTokenRepository.rotate` (obligatorio); `InviteUserInput` con `role: UserRole`, `password?` y `monitorKind?`.
  - `TableStatus = 'AVAILABLE'|'OCCUPIED'|'RESERVED'|'DISABLED'|'active'|'inactive'`, más `zoneId` y `capacity`.
  - `ZoneDTO`/`ReservationDTO` y sus repos.
  - `TableRepository.delete` (borrado físico).
  - Sesión `billRequested`, `requestBill`/`reopenBill`/`moveToTable?`/`getOrCreateActive?`.
  - Códigos `INVALID_SESSION_STATE`, `TABLE_RESERVED`, `ZONE_*`, `TABLE_HAS_ACTIVE_RESERVATION`, `RESERVATION_NOT_FOUND`, `QR_DISABLED` y `ORDERS_NOT_DELIVERED`.
  - `formatCOP`; muchos tipos de ordering (destinos, factura, `PendingOrderSummaryDTO`, `cancelForCheckout`…).

### Por archivo
| Archivo | Nat. | Resolución propuesta |
|---|---|---|
| `identity/dtos.ts` | C | `UserRole` con los 7 roles (wip) y `UserStatus` con `DISABLED` (main). |
| `identity/ports.ts` | C/F | `TenantRepository`: `updateSettings` (wip) + `delete?` (main). `RefreshTokenRepository`: `rotate` (wip) + `revokeAllForUser?` (main; pasarlo a obligatorio es opcional). `InviteUserUseCase = UseCase<InviteUserInput, UserDTO>` (wip), conservando `CreateTeamMemberUseCase` y `ChangePasswordUseCase` (main) con `role` ampliado según D5. |
| `session/dtos.ts` | **F** | Modelo de estado de mesa: decisión **D1** (abajo). Conservar `zoneId`, `capacity` y `deletedAt` de ambos. |
| `session/ports.ts` | **F** | `TableRepository`: `createMany`/`updateMany`/`softDeleteMany` (main) + `ZoneRepository`/`ReservationRepository` (wip). Para `TableRepository.delete` (borrado físico de wip), ver D2; recomendado eliminarlo y usar `softDeleteMany`. En `updateMany` hay que ampliar el tipo de `status` según D1. |
| `common/errors.ts` (auto) | S7 | Unir los códigos sin duplicados y conservar `details` (main). |

---

## 2. identity

### Qué aportó cada rama
- **main**:
  - Gestión de equipo (`ManageTeam`: listar, editar rol/nombre, disable/enable, reset-password) y `ChangePassword`.
  - Estado `DISABLED` (migración `20261026200000`). Login y refresh rechazan a usuarios que no estén `ACTIVE`.
  - Refresh con sha256 (`hashRefreshToken` en `JwtTokenIssuer`), revocar y después guardar (no atómico).
  - `revokeAllForUser` al desactivar o resetear.
  - Registro con compensación (`tenantRepo.delete` si falla el usuario).
  - Email único a nivel global (`findByEmail('', email)`).
  - Rutas de equipo solo para ADMIN; `InviteUser` exige password ≥ 8 y rol MANAGER/STAFF.
- **wip**:
  - Roles WAITER/CASHIER/MONITOR (migraciones `20261021…`) con `monitorKind`.
  - Tenant settings (`operatingMode`, `estimatedPrepMinutes`, `invoiceMode`), con rutas `/tenant/settings` y `/internal/tenant/:id/settings`.
  - `internalAuth.middleware`; `displayName` en las claims.
  - Refresh con sha256 (`tokenHash.ts`) y **rotación atómica** `rotate()` (`updateMany` con CAS sobre `revokedAt`; test de concurrencia).
  - `GET /identity/users` para ADMIN o MANAGER.
  - `InviteUser`: WAITER/CASHIER/MONITOR con password; ADMIN/MANAGER/STAFF sin password quedan INVITED.

### Por archivo
| Archivo | Nat. | Resolución |
|---|---|---|
| `application/RefreshSession.ts` | **F** | Ver D3. Propuesta: `rotate()` atómico de wip y, después, la comprobación de main `user.status !== 'ACTIVE'`. Si el usuario no está activo: `revokeAllForUser(userId)` y `INVALID_CREDENTIALS`. Hay que hacerlo así porque `rotate` ya creó el token nuevo. Importar `hashRefreshToken` de un solo sitio (S1). |
| `infrastructure/prisma/PrismaRefreshTokenRepository.ts` | C | `rotate` (wip) + `revokeAllForUser` (main). |
| `infrastructure/fakes/InMemoryIdentityAdapters.ts` | C | Import único de `hashRefreshToken`; `updateSettings` + `delete`; `rotate` + `revokeAllForUser`. |
| `application/InviteUser.ts` | **F** | Ver D5. Propuesta: lógica de wip (roles nuevos, `monitorKind` obligatorio para MONITOR) + reglas de main (password obligatorio ≥ 8 para **todos**, siempre ACTIVE, ADMIN no invitable, email único global, hasher no opcional). |
| `application/RegisterTenant.ts` | T/C | Estructura de main (try/catch con `tenantRepo.delete?`, `adminDisplayName` opcional, `userRepo.save` dentro del try) + claim `displayName` de wip en `issueAccessToken`. Defaults de settings de wip en el `TenantDTO` (ya fusionado). |
| `app.ts` (8 hunks) | C/F | Instanciar `ManageTeam` y `ChangePassword` (main). Rutas de equipo de main (`PATCH /identity/users/:id`, disable/enable/reset-password) + rutas de settings de wip: conviven. Normalizar el rol con `toUpperCase()` (wip) en todas las rutas. El rol permitido en `GET /identity/users` depende de D4. Arreglar S2. |
| `src/generated/client/*` | T | Descartar los dos lados y regenerar desde el `schema.prisma` fusionado (sin conflicto: Role + 3 roles, UserStatus + DISABLED, campos de Tenant y User). |
| Auto: `Login.ts` | ok | Ya combina la validación de entrada de wip, `status !== 'ACTIVE'` de main y la claim `displayName` de wip. |
| Auto: `JwtTokenIssuer.ts` | **S1** | Ver arriba. |
| Migraciones | aviso | Las de wip (`20261014`, `20261021`) quedan con timestamp anterior a la de main (`20261026`). En una BD que ya aplicó la de main, `migrate deploy` aplica las pendientes y funciona. `migrate dev` puede quejarse del orden. Las de wip añaden `migration_lock.toml`. |

### Tests relevantes
- main:
  - `test-real/refresh.test.ts`: sha256 en BD, replay → 401, usuario DISABLED → 401.
  - `test/unit/{manageTeam,changePassword,login_status_atomic}.test.ts`.
  - `test/integration/identity.test.ts` 17–22.
  - `gateway.test.ts` 24b (MANAGER → 403).
- wip:
  - `test/contract/refresh_token.contract.test.ts`: test 3, doble refresh concurrente → exactamente uno 200.
  - `tenant-settings.contract`, `internal-auth.test`, `login_validation.test`.
  - `identity.test.ts` 16–19 (WAITER, MONITOR, CASHIER).
- Riesgo:
  - S4/S5 fallan seguro hasta decidir D4/D5.
  - Si se queda el refresh de main (no atómico), el test 3 de concurrencia de wip falla.
  - Si se queda el de wip sin la comprobación de estado, falla el caso (h) "usuario DISABLED" de main.

---

## 3. gateway

### Qué aportó cada rama
- **main**:
  - `auth.ts`: un token con `sessionId` sin rol se marca como GUEST.
  - `httpProxy`: **borra las cabeceras de identidad que envíe el cliente** (`x-user-id`, `x-tenant-id`, `x-user-role`, `x-role`, `x-session-id`, `x-table-id`) y reinyecta las del JWT. Corrige el bug de `{}` reescribiendo el body con detección explícita (`content-length > 0`, `transfer-encoding` o claves).
  - routeTable: rutas de equipo (ADMIN) y `/v1/tables/batch*` declaradas antes de `:tableId`.
- **wip**:
  - `x-internal-token` hacia upstream; `fixRequestBody` de http-proxy-middleware (otro arreglo del mismo bug `{}`); timeouts de 30 s.
  - socketProxy, health/readiness, CORS.
  - Rutas FASE B (settings, zonas, reservas, uploads, staff-open, move, bill-*, delay, checkout retry-invoice) con roles waiter/cashier/monitor.

### Por archivo
| Archivo | Nat. | Resolución |
|---|---|---|
| `proxy/httpProxy.ts` | **F** (leve) | Ver D6. Propuesta: (1) borrar las cabeceras de identidad del cliente (main); (2) reinyectar la identidad del JWT; (3) poner `x-internal-token` (wip) **después** del borrado (opcional: borrar también un `x-internal-token` que mande el cliente); (4) **un único** mecanismo de body. Recomendado: el de main, que tiene los tests 29–32 contra un upstream Express real (`{}` con Content-Length 2, sin body no se cuelga, GET/DELETE sin body). `fixRequestBody` probablemente también los pasa, pero no está probado ahí. **No usar los dos a la vez** (doble escritura del body). |
| `routes/routeTable.ts` | C/F | Unir las rutas de equipo de main y `staff-open`/zonas/reservas de wip. Las rutas `/v1/tables/batch*` tienen que ir antes de `/v1/tables/:tableId` (test 33 de main). Quitar el duplicado de S6; el rol de `GET /v1/identity/users` depende de D4. Revisar si `PATCH /v1/identity/users/:id` admite MANAGER (D4). |
| `test/gateway.test.ts` | C | Conservar los dos bloques (CORS, internal token y FASE B de wip; X1 body forwarding y U4 batch de main). Renumerar, porque los tests 29 y 30 existen en ambos. El test 24b de main depende de D4. |

---

## 4. session (el servicio más conflictivo)

### Qué aportó cada rama
- **main** (`c480ea0`):
  - Mesas por lotes: `POST /tables/batch` (prefix/count/start o labels), `PATCH /tables/batch` y `POST /tables/batch/delete`.
  - Etiqueta normalizada (`labelKey`) única por tenant; tope de 500 mesas vivas.
  - **Borrado lógico** (`status:'deleted'`) que rota el QR y rechaza mesas con sesión activa, en Lua atómico.
  - `findById` filtra por tenant.
  - Sesiones en Lua:
    - `LUA_SAVE_ACTIVE`: un solo ganador por mesa; comprueba **atómicamente** que la mesa exista, no esté `deleted` y tenga `status=='active'`.
    - `LUA_CLOSE`: solo borra el puntero si apunta a esa sesión, lo que evita el *stale close*.
    - `LUA_TOUCH`: no resucita sesiones no activas.
  - Ids y QR con `randomUUID`/`randomBytes(16)`.
- **wip**:
  - Zonas, capacidad y reservas (ventana QR [-30 min, +2 h] → `TABLE_RESERVED`).
  - Estado de mesa en mayúsculas `AVAILABLE|OCCUPIED|RESERVED|DISABLED`, con mapeo de `active/inactive`. `zoneId` **obligatorio** en `POST /tables`.
  - `DELETE /tables/:id` **físico**, que bloquea si hay sesión `active|billRequested` o reserva activa.
  - Estado de sesión `billRequested` (bill-request/bill-reopen), `staff-open`, move-table atómico (Lua).
  - `getOrCreateActive` atómico (Lua, reutiliza `active|billRequested`). TTL de 1 h con touch.
  - Eventos `table:status-changed` session→Redis→ordering.
  - `waiter_only` → `QR_DISABLED`; `internalAuth`; `requireStaffRole` con waiter/cashier/monitor.

### Por archivo
| Archivo | Nat. | Resolución |
|---|---|---|
| `application/TableUseCases.ts` | **F** | `CreateTableUseCaseImpl`: unir la validación de wip (zona, capacidad, estado) con `normalizeTableLabel` y `createMany` de main (unicidad de etiqueta y tope). Crear con el `status` normalizado según D1, más `zoneId` y `capacity`. Mantener las clases batch de main. Rotación de QR: `randomBytes(16)` (main), sin el prefijo `rotated-` de wip. **Riesgo de corrección**: main rota el QR con `tableRepo.save` (no es Lua). Aceptable. |
| `infrastructure/redis/RedisTableRepository.ts` | **F** | `save`: combinar el default `capacity` de wip con `labelKey`, `tenantId` y `srem` si `deleted` de main. `findById`: filtro de tenant (main) + defaults de wip. `listByTenant`: excluir `deleted` (main) + defaults de wip. `delete` físico de wip: según D2, sustituir por `softDeleteMany([id])`. **Lua de main**: `LUA_UPDATE_MANY` y `LUA_SOFT_DELETE_MANY` tienen que conocer el vocabulario D1. Además `LUA_SOFT_DELETE_MANY` solo considera ocupada una sesión con `status=='active'`: **con wip, una mesa en `billRequested` se podría borrar**. Hay que ampliarlo a `billRequested` y comprobar las reservas activas (clave `table:{tableId}:reservations` de wip; ojo, **no lleva tenant**). |
| `infrastructure/redis/RedisTableSessionRepository.ts` | **F** | Ver D7. Propuesta, una sola ruta atómica: el Lua de apertura de main (comprueba la mesa) ampliado para (a) reutilizar una sesión existente `active` **o** `billRequested`, y (b) aceptar el estado "habilitado" según D1 (hoy exige `tableObj.status=='active'`, así que **cualquier mesa de wip con `AVAILABLE` daría `TABLE_INACTIVE`**). `getOrCreateActive` (que usa el use case) debe delegar en ese Lua. Así se conserva el test (g) de main, "softDeleteMany vs apertura concurrente". `close`: `LUA_CLOSE` de main (el `close` de wip borra el puntero sin comprobar que sea suyo: bug de *stale close*). `touch`: `LUA_TOUCH` de main, ampliado a `billRequested` (si no, falla el test 2 de wip en `session_ttl`, "solicitar cuenta renueva TTL"). Mantener `requestBill`, `reopenBill` y `moveToTable` de wip. |
| `application/SessionUseCases.ts` | T/C | Import de `crypto` (main) + `SessionEventPublisherPort` (wip); `sessionId` con `randomBytes` (main); variable `candidateSession` (wip); token con `session.sessionId` (`saved` ya no existe). Comprobación de mesa: `deleted` → `TABLE_NOT_FOUND` (main) y `DISABLED/inactive` → `TABLE_INACTIVE` (wip). Ya fusionado así fuera de los marcadores. |
| `app.ts` | C | `internalAuthMiddleware`, repos de zona y reserva (wip) + use cases batch (main). `InMemoryTableRepository.setSessionRepository(sessionRepo)` (main) cuando se use el fake. `CreateTableUseCaseImpl(tableRepo, zoneRepo)`. |
| `interfaces/http/tables.routes.ts` | **F** | Rutas batch de main (antes de `/:tableId`) + GET enriquecido de wip (OCCUPIED/RESERVED derivados) + PATCH de wip (zona, capacidad). El PATCH debería pasar por `updateMany` (main) para respetar la unicidad de etiqueta. `DELETE /:tableId` según D2. Roles de lectura de wip (waiter/cashier/monitor). |
| `interfaces/http/middleware/errorHandler.ts` | T | Unión de los case 409 de ambos lados. |
| `infrastructure/fakes/InMemorySessionAdapters.ts` | C | Unir: `IdentitySettings` fake (wip) + `createMany`/`updateMany`/`softDeleteMany` (main) + defaults de wip; `delete` según D2. |
| `test/helpers/sessionTestApp.ts` | C | Repo de zona con `zone-1` (wip) + `new InMemoryTableRepository(sessionRepo)` (main); semilla con `zoneId` **y** `labelKey`. |

### Tests en riesgo
- main:
  - `test/integration/tables_batch.test.ts`: `POST /tables` solo con `label` → 201. **Choca con wip**, que exige `zoneId` → 400.
  - `test/unit/tableBatch.test.ts`.
  - `test-real/tables_batch.test.ts` (a–h; la (g) es la concurrencia borrado/apertura).
  - `test-real/atomic_qr.test.ts`: el test 4 cubre *stale close* y que touch no resucite.
- wip:
  - `test/contract/zones-reservations.contract.test.ts`: `zoneId` obligatorio; enum `AVAILABLE|OCCUPIED|RESERVED|DISABLED` aceptado en POST y PATCH; `DELETE /tables/:id` → 409 con sesión o reserva.
  - `session_atomic`, `session_ttl`, `session_status_transitions` (`billRequested` reutiliza sesión), `move_table` (`TABLE_INACTIVE` en mesa deshabilitada), `waiter-mode`.
- Riesgo alto: sin decidir D1, D2 y D7 fallan suites enteras de alguno de los dos lados. Además, los datos Redis de dev existentes tienen mesas con `AVAILABLE`, y main los trataría como inactivos.

---

## 5. catalog

### Qué aportó cada rama
- **main** (`3e622bc`):
  - `context.ts`: el rol privilegiado **solo sale de un JWT HS256 verificado** con `JWT_SECRET`. `x-user-role` nunca concede ADMIN/MANAGER/STAFF y solo sirve para degradar a guest.
  - `assertAdminOrManager` y `assertNotGuest` en los resolvers.
  - Aislamiento de tenant en `PrismaProductRepository.save` (la categoría y el producto deben ser del tenant) y en `attachModifierGroup`/`updateProduct`.
  - `InMemoryProductRepository` movido a `persistence/`.
- **wip**:
  - `destination` por categoría (`kitchen|bar`, con migración), `prepTimeMinutes` e `imageUrl`, uploads.
  - `internalAuth.middleware`; `authz.requireRole` basado en `context.role`, que en wip se sigue leyendo de `x-user-role`, porque el context de wip es el de la base.
  - Health con Postgres; ordenación por nombre.

### Por archivo
| Archivo | Nat. | Resolución |
|---|---|---|
| `interfaces/graphql/resolvers.ts` (14 hunks) | T | Mismo propósito en las dos ramas. Quedarse con `assertAdminOrManager` de main (cubre también `isGuest`) y quitar el import de `requireRole`, o hacer que `requireRole` llame a lo mismo. Conservar los resolvers de campo de wip (`prepTimeMinutes`, `imageUrl`, `destination`). |
| `infrastructure/persistence/PrismaProductRepository.ts` | C | `save` de main (comprueba la categoría del tenant, update/create separados) + campo `prepTimeMinutes` de wip en `update` y `create`. |
| `infrastructure/fakes/InMemoryCatalogAdapters.ts` | C | Main sacó `InMemoryProductRepository` a `persistence/`; llevar ahí los campos y semillas de wip (`prepTimeMinutes`, `destination` en categorías) y quitar la clase duplicada del fake. |
| `test/integration/catalog.graphql.test.ts` | **F** | Depende de D8 (cabecera `x-user-role` vs `Authorization: Bearer`). |
| Auto: `ProductUseCases.ts`, `package.json` | ok/revisar | `UpdateProductUseCaseImpl(productRepo, categoryRepo)` (main) + `prepTimeMinutes` (wip). |
| `generated/client` | S8 | Regenerar. |

### Conflicto funcional clave (D8): de dónde sale el rol en catalog
- Con el `context.ts` de main, **todos** los tests de wip que mandan `x-user-role: ADMIN` fallan con FORBIDDEN: `test/contract/authz.contract.test.ts`, `product-prep-time.contract.test.ts` y la parte de wip de `catalog.graphql.test.ts`.
- En runtime funciona si el frontend llama por el gateway con `Authorization` (http-proxy-middleware lo reenvía) y catalog tiene `JWT_SECRET` en su entorno.
- Tests de main: `test/integration/authorization.graphql.test.ts`, `test-real/{authorization,tenant_isolation}.test.ts` y `test/unit/catalog.usecases.test.ts`.
- **No hay choque** entre el aislamiento de tenant de main y el destino por categoría de wip: se componen. El riesgo real está en ordering (ver S10 en §6).

---

## 6. ordering (el mayor volumen)

### Qué aportó cada rama
- **main** (`2bbcea8`, ADR `2026-10-26-hardening-ordering.md`):
  - Cantidad entera 1–99 (`domain/validation.ts`).
  - `TransactionCoordinator` con `pg_advisory_xact_lock` por (tenant, session): pedido, carrito y cobro serializados.
  - **Reserva de snapshot del carrito** (`reserveCart` con operationId/lease/heartbeat, fence en Postgres `cart_reservation_fences`, ack/restore y recuperación de huérfanas).
  - Cobro dentro del lock (relee el pago y las órdenes dentro de la transacción).
  - Outbox e idempotencia de `session.checkout-completed` (eventId determinista); `clearAll` del carrito.
  - `assertSessionActive` (sesión `active` + pago previo → `SESSION_NOT_ACTIVE` 409; mesa distinta → `VALIDATION_ERROR` 400; transporte → `SESSION_UNREACHABLE` 502); timeouts de 5 s en los adaptadores de sesión y catálogo.
  - `CART_BUSY` 409; cancelación solo admin/manager (`POST|PATCH /orders/:id/cancel`, y STAFF no puede poner CANCELLED por `/status`).
  - Hook de simulación `session-catalog-down` metido en `app.ts` de producción (olor de código).
- **wip**:
  - `SESSION_NOT_ORDERABLE` 409 (cart/orders solo en `active`), `TABLE_MISMATCH` 409 y `tableId` derivado de la sesión (`sessionGuard.ts`). El checkout admite `active|billRequested`.
  - `waiter_only`; destinos kitchen/bar (`kitchenStatus`/`barStatus`, progresión por destino); `estimatedMinutes`/`delay`/SLA/notas/historial (`OrderStatusEvent`).
  - `takeSnapshot`/`restoreCart` y `upsertItem` atómicos en Redis (otro mecanismo anti doble confirmación).
  - Factura DIAN con Moca (`invoiceProvider`, `retry-invoice`); service calls; realtime Socket.io; `RedisEventSubscriber` (eventos de mesa de session).
  - **409 `ORDERS_NOT_DELIVERED`**, `closePendingOrders` solo admin/manager y `cancelForCheckout` (ADR `2026-11-09`); `internalAuth`, `requireGatewayIdentity`.

### Por archivo
| Archivo | Nat. | Resolución |
|---|---|---|
| `application/ConfirmCheckout.ts` (7 hunks) | **F** | Ver D9; es el núcleo. Esqueleto de main (recuperación de reserva, `checkoutWork` dentro de `runInSessionLock`, outbox, `clearAll`) + guardia de sesión de wip (`billRequested` válido, `tableId` derivado; ver D10) + **comprobación de `pending` (PLACED/IN_KITCHEN/READY) y 403 por rol DENTRO de `checkoutWork`** sobre las órdenes leídas en la transacción + `cancelForCheckout` **con el mismo `tx`** (hoy abre su propio `$transaction`; añadir el parámetro `tx`). La factura DIAN va **fuera del lock**, después del commit, actualizando el `invoiceStatus` del pago, o antes del lock con el riesgo de que cambie el total. El ADR de main prohíbe I/O externa con el lock tomado (test `io_outside_lock`). Eventos `order.status-changed` y `checkout-completed` después del commit; payload con `eventId` (main) y con `tableId` efectivo. |
| `application/CheckoutUseCases.ts` (GetBill) | C | El constructor recibe `invoiceProvider` (wip) **y** `txCoordinator` (main). Conviene pasar a un objeto de opciones para no depender del orden posicional (app.ts y los helpers de test lo usan). |
| `application/CartUseCases.ts` | C/F | Constructor unificado: `paymentRepo`, `sessionService`, `orderRepo` y `txCoordinator` (main) + `catalogValidation` e `identitySettings` (wip). Recuperación de reserva y `assertItemNotReserved` (main) + `waiter_only` y `PRODUCT_UNAVAILABLE` (wip). Para la guardia de sesión hay que elegir el código: D10. Elegir **un** mecanismo de añadido atómico: `addItemAtomic` (main, con tests de concurrencia multi-instancia) o `upsertItem` (wip, con `cart_concurrency.contract`). Recomendado main y adaptar el test de wip. |
| `application/OrderUseCases.ts` | **F** | `confirmOrder`: mecanismo de reserva y fence de main (lock solo para Postgres, catálogo fuera del lock) + datos de negocio de wip (destinos, `estimatedMinutes` con settings del tenant, notas ≤ 280, `waiter_only`, `effectiveTableId`). Descartar `takeSnapshot`/`restoreCart` de wip en este flujo. `updateOrderStatus`: lógica por destino de wip. Para CANCELLED, **no** usar el `orderRepo.cancel` de main tal cual: no pone `kitchenStatus`/`barStatus` en CANCELLED y la orden se quedaría en el KDS (justo el bug del ADR de wip). Ampliar `cancel` para que cancele también los destinos no nulos, o usar el `updateStatus` de wip con `cancelledAt`. |
| `interfaces/http/orders.routes.ts` | F (roles) | `handleCancelOrder` (POST y PATCH, main) + rutas `/history` y `/delay` de wip. En `/status`, `isStaff` con monitor/waiter (wip). **Pero** el bloqueo de CANCELLED debe ser "si el rol no es admin/manager → 403", no solo `=== 'staff'`; si no, monitor/waiter podrían cancelar por `/status`. Hay que definir `normalizedRole` (si se elige HEAD, la variable no existe y no compila). |
| `interfaces/http/cart.routes.ts` | T | `parseCartItemQuantity` (main) + pasar `role` (wip) al use case. |
| `domain/errors.ts` | C/F | Mantener todas las clases. Ver D10 por los códigos duplicados `SESSION_NOT_ACTIVE`/`SESSION_NOT_ORDERABLE` y `VALIDATION_ERROR`/`TABLE_MISMATCH`. |
| `interfaces/http/middleware/errorHandler.ts` | T | Unión: 409 para `INVALID_STATUS_TRANSITION`, `SESSION_NOT_ORDERABLE`, `SESSION_NOT_ACTIVE`, `TABLE_MISMATCH`, `PRODUCT_UNAVAILABLE`, `ORDER_ALREADY_TERMINAL`, `ORDERS_NOT_DELIVERED` y `CART_BUSY`; 502 para `CATALOG_UNREACHABLE`, `SESSION_CLOSE_FAILED` y `SESSION_UNREACHABLE`. |
| `domain/pricing.ts` | T | `validateQuantity()` de main (misma regla). |
| `infrastructure/catalog/GraphqlCatalogValidationAdapter.ts` | **S10 / C** | Timeout con AbortController (main) + `x-internal-token` (wip) + **mapear `destination: rawProduct.category?.destination`** (wip). Si se toma el lado de main, la query sigue pidiendo `category { destination }`, pero el `ValidatedProduct` **pierde `destination`**: todo va a cocina en silencio y el monitor de bar nunca recibe nada. |
| `infrastructure/session/HttpSessionServiceAdapter.ts` | **S3** | Ver §0. Ampliar `SessionInfo.status` a `'active'|'billRequested'|'closed'`. |
| `infrastructure/persistence/PrismaOrderRepository.ts` | C | `getOrderHistory` (wip) + `claimReservationFence`/`abortReservationFence` (main). `save`, `findById` y `listBySession` ya combinan `tx` (main) con los campos de destino (wip). Añadir `tx?` a `cancelForCheckout`. |
| `infrastructure/persistence/RedisCartRepository.ts` | C | Unir imports y métodos. Decidir entre `upsertItem`/`takeSnapshot` (wip) y `addItemAtomic`/`reserveCart` (main) y no dejar dos caminos vivos. `ConfirmCheckout` debe usar `clearAll` (main), que limpia también las claves de reserva. |
| `infrastructure/fakes/InMemoryOrderingAdapters.ts`, `test/helpers/seededOrderingApp.ts` | C | Unir fakes y wiring (constructores nuevos). |
| `app.ts` | C | Deps `identitySettings`, `invoiceProvider`, `prisma` y `redis` (wip) + `txCoordinator` (main); constructores unificados. Recomendado **quitar** el hook `session-catalog-down` de producción y llevarlo al helper de test. |

### Tests en riesgo (contradicciones directas entre ramas)
- **Mesa distinta**:
  - main `test/integration/paid_session_and_cancellation.test.ts` ("rejects confirm with **400 VALIDATION_ERROR** on table mismatch").
  - wip `test/contract/session_guards.contract.test.ts` (**409 TABLE_MISMATCH** en confirm, service-call y checkout).
  - Uno de los dos falla seguro (D10).
- **Sesión no pedible**:
  - main espera `SESSION_NOT_ACTIVE`: `paid_session_and_cancellation`, `test-real/paid_session_concurrency`, `io_outside_lock` ("SessionNotActiveError").
  - wip espera `SESSION_NOT_ORDERABLE`: `session_guards`. El frontend de wip lo usa en 4 archivos; main no usa `SESSION_NOT_ACTIVE` en el frontend.
- **Checkout en billRequested**: con `assertSessionActive` (solo `active`), el checkout de una mesa que pidió la cuenta → 409. Eso rompe el flujo de wip (`session_status_transitions` y el flujo de cuenta del frontend).
- **409 ORDERS_NOT_DELIVERED**: wip `test/unit/checkout_pending.test.ts` y `test/contract/checkout_pending.contract.test.ts` (a–i). Van a necesitar el `txCoordinator` y el fake de reserva si el constructor cambia.
- **Concurrencia**:
  - main `test-real/{cart_reservation_concurrency (1a–11), paid_session_concurrency, io_outside_lock, quantity}`.
  - wip `cart_concurrency.contract` (8 adiciones → cantidad 9; doble confirmación → el perdedor da `CART_EMPTY`; el test 3 de main acepta `CART_BUSY` o `CART_EMPTY`, así que es compatible).
- **Cancelación por /status**: main "STAFF → 403" + wip (monitor/waiter avanzan estados). Compatibles si se aplica la regla propuesta.
- **Timeouts**: main `test/integration/session_timeout.test.ts` y `test/unit/http_session_service_adapter.test.ts` dependen del `getSession` de main (S3).

---

## 7. CONFLICTOS FUNCIONALES y decisiones

| ID | Conflicto | Opciones | Recomendación | ¿Decide el usuario? |
|---|---|---|---|---|
| **D1** | Modelo de estado de mesa: main `active|inactive|deleted` (minúsculas, en Lua) vs wip `AVAILABLE|OCCUPIED|RESERVED|DISABLED` (y `zoneId` obligatorio) | (a) Persistir el vocabulario de main y exponer el de wip como estado **derivado** en GET (OCCUPIED/RESERVED calculados), con la entrada aceptando ambos vocabularios y `AVAILABLE→active`, `DISABLED→inactive`. (b) Persistir el vocabulario de wip y reescribir los Lua de main (`status ~= 'DISABLED'`, borrado como `DELETED`). | (a): menos Lua que tocar, conserva los tests de main y la lógica de prioridad de wip. Implica que POST/PATCH **ya no persisten OCCUPIED/RESERVED** (hay que adaptar el test "Consistencia de enum" de wip) y migrar los datos Redis existentes (`AVAILABLE`→`active`). | **Sí** |
| **D2** | Borrar mesa: main borrado lógico por lotes (rota QR, libera etiqueta, Lua atómico) vs wip `DELETE /tables/:id` físico (409 con sesión `active|billRequested` o reserva activa) | (a) `DELETE /:id` = `softDeleteMany([id])`, ampliando el Lua a `billRequested` y a reservas activas. (b) Mantener los dos caminos. | (a). Ojo: hoy el Lua de main **permite borrar una mesa en `billRequested`**. | Sí (confirmar que una reserva activa bloquea también el borrado por lotes) |
| **D3** | Refresh token: main (sha256, revocar y guardar no atómico, rechaza no-ACTIVE, revoca todo al desactivar) vs wip (sha256, `rotate()` atómico con CAS) | Combinar. | `rotate` de wip + comprobación de estado de main + `revokeAllForUser` si no está activo. No es una elección real: es una unión. | No |
| **D4** | ¿MANAGER puede listar/gestionar el equipo? main: solo ADMIN (identity test 17, gateway 24b). wip: GET para ADMIN y MANAGER (identity test 16). | (a) Solo ADMIN. (b) MANAGER lee y ADMIN escribe. (c) MANAGER lee y escribe salvo admins. | (b), coherente con que el manager gestione turnos de mesero y caja. | **Sí** |
| **D5** | Alta de miembros: main (password obligatorio ≥ 8 para todos, solo MANAGER/STAFF, ACTIVE, email único global) vs wip (7 roles, password solo para WAITER/CASHIER/MONITOR, el resto queda INVITED sin flujo de aceptación, ADMIN invitable, email único por tenant) | (a) Reglas de main + roles nuevos de wip. (b) Reglas de wip. | (a): un usuario INVITED con `pending_invitation_hash` no puede entrar nunca. Email global, porque el login sin `tenantSlug` busca por email global. ADMIN no invitable. `ManageTeam.updateUser` debe aceptar WAITER/CASHIER/MONITOR (y `monitorKind`). | **Sí** (¿se puede crear un ADMIN?, ¿INVITED tiene sentido?) |
| **D6** | Proxy: dos arreglos del mismo bug de body `{}` | `fixRequestBody` (wip) vs reescritura explícita (main) | Main (tiene los tests 29–32 con upstream real) + borrado de cabeceras de main + `x-internal-token` de wip. Nunca los dos mecanismos a la vez. | No |
| **D7** | Apertura y cierre de sesión en Redis: Lua de main (comprueba mesa y reutiliza solo `active`; close/touch seguros) vs `getOrCreateActive` de wip (reutiliza `billRequested`; no comprueba mesa dentro del Lua; close/touch no atómicos) | Unir en un solo Lua. | Lua de main ampliado a `billRequested` y al vocabulario D1; `LUA_CLOSE` de main (corrige el *stale close* de wip); `LUA_TOUCH` ampliado a `billRequested`. | No (técnica), condicionada por D1 |
| **D8** | Autenticación en catalog: main solo confía en JWT verificado vs wip confía en `x-user-role` (con `x-internal-token`) | (a) Solo JWT (reescribir los tests de wip con Bearer; catalog necesita `JWT_SECRET`). (b) JWT **o** `x-user-role` solo si llega un `x-internal-token` válido (el gateway de main ya borra el `x-user-role` del cliente). | (b) si se quiere mantener la confianza en el gateway e interna; (a) si se quiere defensa en profundidad máxima. | **Sí** (modelo de seguridad) |
| **D9** | Checkout: transacción con lock + outbox (main) vs 409 ORDERS_NOT_DELIVERED + `cancelForCheckout` + DIAN (wip) | Unir sobre el esqueleto de main. | Ver §6. La comprobación de `pending` y `cancelForCheckout` van **dentro** del lock y con el mismo `tx` que el pago; si no, una orden creada entre la comprobación y el pago se cobra y se queda en el KDS (el bug que motivó el ADR de wip). DIAN fuera del lock. | No (el comportamiento ya lo decidió el usuario en el ADR de wip; solo se integra) |
| **D10** | Códigos y estados HTTP duplicados en ordering: `SESSION_NOT_ACTIVE` vs `SESSION_NOT_ORDERABLE` (los dos 409); mesa distinta `VALIDATION_ERROR` 400 (main) vs `TABLE_MISMATCH` 409 (wip); sesión válida para checkout `active` (main) vs `active|billRequested` (wip) | (a) Códigos de wip (los usa el frontend) y `SESSION_NOT_ACTIVE` solo para "sesión ya pagada". (b) Unificar todo en un código. | (a): `TABLE_MISMATCH` 409; checkout admite `billRequested`; cart/confirm solo `active`. Adaptar los tests de main (`paid_session_and_cancellation`, `io_outside_lock`). Dar de alta `CART_BUSY` en el frontend (hoy nadie lo maneja). | **Sí** (contrato de API) |
| D11 | Cancelar por `/orders/:id/status` | main bloquea solo STAFF; wip deja avanzar estados a monitor/waiter | Avanzar: staff/monitor/waiter/admin/manager. CANCELLED: solo admin/manager. `cancel()` debe cancelar también los destinos. | No |
| D12 | `zoneId` obligatorio en `POST /tables` (wip) vs batch de main sin zona | (a) Batch con `zoneId` común obligatorio. (b) Zona por defecto. | (a) | **Sí** |

---

## 8. Orden de resolución y dependencias

1. **shared-types** primero; todo compila contra él. Requiere decidir D1 (tipos de `TableDTO.status` y `updateMany`) y D5 (tipo de `role`).
2. **identity**: `schema.prisma` (ya fusionado) → `prisma generate` (descartar el cliente generado en conflicto) → S1, S2, D3, D5, D4 → tests S4/S5. Bloquea a gateway (roles de rutas) y a ordering/session (settings internos).
3. **session**: D1, D2, D7 y D12. Es la base del contrato de estado de sesión (`billRequested`) que consume ordering y de los eventos de mesa.
4. **catalog**: D8 → resolvers, repos y fakes → `prisma generate`. Antes de ordering, porque ordering depende del campo `destination` y del modelo de autenticación interno.
5. **gateway**: D6, la routeTable con los roles definidos en D4 y las rutas batch, y los tests.
6. **ordering**: el último, porque depende de 1, 3 y 4. Orden interno sugerido:
   1. `errors` y `errorHandler` (D10).
   2. Adaptadores HTTP (S3, S10).
   3. Repos (`PrismaOrderRepository` con `tx` en `cancelForCheckout`; `RedisCartRepository` con un solo mecanismo).
   4. `CartUseCases` y `OrderUseCases`.
   5. `ConfirmCheckout` y `CheckoutUseCases` (D9).
   6. `app.ts` y helpers.
   7. Tests.
7. Fuera de este alcance pero acoplado: `docker-compose.yml` y el `package.json` raíz, ambos en conflicto. Catalog necesita `JWT_SECRET` (D8) e `INTERNAL_SHARED_SECRET` debe estar en todos los servicios. Los scripts `test:real` (main) y `test:contract` (wip) tienen que convivir.
8. Verificación final: `tsc` por servicio (detecta S1, S2 y S3); suites unitarias e integración; luego `test-real` de main y `test/contract` de wip con Postgres y Redis reales.
