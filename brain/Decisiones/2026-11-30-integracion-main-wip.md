# ADR: integración de `origin/main` con `wip/correcciones-qa-y-notas`

- **Fecha:** 2026-11-30
- **Estado:** Aceptado. El usuario respondió "todas recomendadas" al bloqueo Q1-Q12; lo transmitió claude en `brain/Handoffs/2026-11-30-1402-claude-a-planner.md`.
- **Reemplaza:** la propuesta `2026-11-09-propuesta-integracion-main-wip.md`, que queda aplicada en su opción 1.
- **Hilo:** `integracion-main-wip`
- **Relacionados:**
  - `2026-11-30-matriz-roles-integracion.md`: matriz de roles por ruta reconciliada (normativa).
  - `2026-11-09-cobro-con-ordenes-sin-entregar.md`: D2, sigue vigente.
  - `2026-10-21-perfil-caja-permisos.md`: perfil de caja, sigue vigente.
  - `2026-10-14-linea-grafica-suite.md`: línea gráfica, ratificada.
  - `2026-10-26-hardening-ordering.md`: viene de main, sigue vigente.
- **Inventario:** `brain/Referencias/2026-11-30-integracion-main-wip/`. Contiene `inv-roles`, `inv-migraciones`, `inv-backend`, `inv-frontend` y la lista de los 61 archivos en conflicto.

## Contexto

Las dos ramas divergen desde `a2c0f09`.

- **`origin/main` (`fe0606a`, 16 commits):**
  - roles MANAGER y STAFF, y gestión de equipo;
  - estado de usuario `DISABLED`;
  - hardening de los 5 servicios;
  - mesas por lotes con borrado lógico y rotación atómica de QR;
  - dashboard en Lima & Tinta;
  - CI y harness `test:hardening` (`test-real`);
  - hooks de guard.
- **wip (`7334372`, 14 commits):**
  - línea gráfica Suite;
  - roles WAITER, CASHIER y MONITOR, con sus terminales;
  - destino por categoría;
  - TTL de sesión;
  - DIAN con Moca;
  - eventos de mesa;
  - `formatCOP`;
  - D2: 409 `ORDERS_NOT_DELIVERED` con override;
  - logout y STAFF acotado.

El merge de prueba deja 61 archivos en conflicto textual y 9 roturas silenciosas, S1 a S10 (ver `inv-backend.md` §0).

## Decisiones del usuario (Q1-Q12; todas en su opción A)

1. **Estrategia (Q1).**
   - Merge de `origin/main` en la rama `integracion/main-wip`, creada desde `7334372`.
   - Se trabaja en el worktree `C:\Users\jcgm1\Projects\resto-integracion`, fuera de OneDrive.
   - No se hace push ni PR, y no se tocan `main` ni `wip/correcciones-qa-y-notas`.
   - Los commits (Conventional Commits) van solo en `integracion/main-wip`.
2. **Línea gráfica (Q2).**
   - Suite es la única línea gráfica.
   - Se descartan `apps/admin-dashboard/src/app/(panel)/dashboard/page.tsx` de main, `src/components/dashboard/dashboardStyles.ts` y `apps/admin-dashboard/.impeccable/mocks/**`.
   - Todo lo que sobrevive de main (mesas por lotes, equipo, checkout) se reestiliza en Suite.
   - Al final no puede quedar ningún uso de `--bento-lima`, `--bento-tinta`, `--bento-papel` ni `--bento-hueso`.
3. **Mesas en el panel (Q3).**
   - Las mesas viven en "Resumen y Mesas" (`/dashboard`) con un **modo gestión** para A y M: selección múltiple, crear en lote con zona común y capacidad, editar en lote, borrar en lote y rotar QR.
   - `/mesas` redirige a `/dashboard`.
4. **Borrado y estados de mesa (Q4).**
   - El borrado es lógico (main), con la regla 409 de wip: no se borra una mesa con sesión `active` o `billRequested`, ni con una reserva vigente. La regla vale para el borrado individual y para el de lote.
   - **Persistencia:** el campo `status` guarda el ciclo de vida de main: `active`, `inactive` o `deleted`.
   - **Respuesta de la API:**
     - `status` es el estado efectivo de wip: `DISABLED` si la mesa está inactiva; si no, `OCCUPIED`, `RESERVED` o `AVAILABLE`, según sesiones y reservas.
     - La respuesta añade `lifecycle` con el ciclo de vida.
     - Las mesas `deleted` no se listan.
   - **Escritura:** acepta los dos vocabularios.
     - `AVAILABLE` se guarda como `active`, y `DISABLED` como `inactive`.
     - `OCCUPIED` y `RESERVED` no se persisten (400 `VALIDATION_ERROR`).
   - Las claves Redis existentes se migran con un script idempotente: `AVAILABLE`, `OCCUPIED` y `RESERVED` pasan a `active`, y `DISABLED` a `inactive`.
5. **STAFF (Q5).**
   - Se mantiene en el enum y en la API, pero la UI no lo ofrece al crear usuarios.
   - Ve el panel según la matriz: Resumen y Mesas sin gestión, KDS, Meseros, Checkout sin override, y Ajustes con solo "Mi contraseña".
6. **Equipo (Q6).**
   - `/ajustes` tiene una sección Equipo con la UX de main (tabla, modales de rol, desactivar y reset, y "Mi contraseña") ampliada a WAITER, CASHIER y MONITOR (con `monitorKind`).
   - La facturación DIAN de wip va en su propia pestaña, "Facturación".
   - Se quita el `FeatureGuard multi-language`, que ocultaba `/ajustes`.
   - Reglas:
     - solo ADMIN crea y edita; MANAGER solo lee;
     - la contraseña es obligatoria, de 8 caracteres o más, y el usuario se crea `ACTIVE`;
     - el email es único a nivel global;
     - no se pueden crear ADMIN;
     - un ADMIN no puede cambiar su propio rol ni desactivarse.
7. **Cancelar órdenes (Q7).**
   - Solo ADMIN y MANAGER, tanto por `/status → CANCELLED` como por `/cancel`.
   - Al cancelar, también pasan a `CANCELLED` `kitchenStatus` y `barStatus`.
8. **Pagos (Q8).** No aparece en el menú lateral. La ruta queda para A y M.
9. **Seguridad (Q9).** Se corrigen en este hilo, con test en rojo primero:
   - **H1:** un guest lee órdenes de otra sesión porque la comparación de rol distingue mayúsculas (`'guest'` frente a `GUEST`).
   - **H2:** C, MON y CU operan el carrito de otra sesión con `body.sessionId`.
   - **H4:** `lib/auth` permite el panel a roles desconocidos.
   - **H5:** `TerminalShell` no filtra por rol.
10. **Hooks y CI (Q10).**
    - `.claude/settings.json` y `.codex/hooks.json` no se versionan. `.claude/` sigue ignorado, salvo `.claude/skills/team-resume/SKILL.md`, que ya estaba versionado.
    - `.team/guard/*` y `.team/notify.sh` se conservan como archivos, sin activar.
    - La CI de main se ajusta al health `live`/`ready` del gateway.
    - Los tests de contrato de wip (`test/contract/**`) pasan al harness `test-real` de main (`jest.real.config.js` y `pnpm test:hardening`), así que dejan de formar parte de `pnpm -r run test`.
11. **brain/ y .team/ (Q11).**
    - Se queda la versión de wip, y se anexan los handoffs, verificaciones, backlog, ADR y fichas que añadió main y que no chocan.
    - `brain/Equipo/Protocolo.md` y `Comandos.md` se quedan con la versión de wip. El planificador temporal es el agente Herdr `planner`.
    - Se descarta `second-brain/`.
12. **Docker (Q12).**
    - El stack de wip se para **sin `-v`**.
    - La integración levanta su propio stack (proyecto compose `resto-integracion`, con volúmenes nuevos).
    - Las BDs existentes (wip y `resto-main-test`) solo se prueban sobre **copias** (`pg_dump`/restore; Redis, por copia de volumen con montaje de solo lectura).
    - Está prohibido usar `down -v` o `migrate reset` sobre volúmenes existentes.

## Decisiones técnicas (del planificador, sin objeción del usuario)

- **Códigos de error de ordering:**
  - `TABLE_MISMATCH` 409.
  - `SESSION_NOT_ORDERABLE` 409, para carrito y pedido fuera de `active`.
  - `SESSION_NOT_ACTIVE` 409, solo para "sesión ya pagada".
  - El checkout admite `active` y `billRequested`.
  - `CART_BUSY` 409 se mantiene, y el frontend lo muestra con un mensaje claro.
- **Checkout:**
  - El esqueleto es el de main: `runInSessionLock`, recuperación de la reserva del carrito, outbox, `eventId` determinista y `clearAll`.
  - Dentro del lock y con el mismo `tx` van la comprobación de pendientes (D2), el 403 por rol de `closePendingOrders` y `cancelForCheckout`, que recibe el `tx`.
  - La factura DIAN se emite fuera del lock, después del commit.
- **Carrito:** un solo mecanismo atómico, el de main (`addItemAtomic`, `reserveCart` con fence). Se retiran `upsertItem`, `takeSnapshot` y `restoreCart` de wip, y se adapta `cart_concurrency.contract` de wip.
- **Fence de reservas:** la tabla `cart_reservation_fences` pasa a ser una migración Prisma de ordering (S9) en lugar de DDL en runtime.
- **Identity, refresh:** se usa `rotate()` atómico de wip y después la comprobación de main de que el usuario esté `ACTIVE`. Si no lo está, se ejecuta `revokeAllForUser` y se devuelve `INVALID_CREDENTIALS`. `hashRefreshToken` vive solo en `tokenHash.ts` (S1).
- **Gateway:**
  - Borra las cabeceras de identidad del cliente y reinyecta las del JWT, más `x-internal-token`.
  - Hay un único arreglo del body `{}`, el de main. No se usa `fixRequestBody` a la vez.
  - Las rutas `/v1/tables/batch*` se declaran antes de `/:tableId`.
- **Catalog:** obtiene el rol de un JWT verificado o de `x-user-role` con un `x-internal-token` válido. Necesita `JWT_SECRET` en su entorno. Los tests de wip que mandan `x-user-role` lo hacen con el token interno.
- **Session:**
  - Un único Lua de apertura, el de main, ampliado para reutilizar sesiones `billRequested` y para entender el vocabulario de Q4.
  - `LUA_CLOSE` de main, que evita que un cierre viejo borre una sesión nueva.
  - `LUA_TOUCH` de main, ampliado a `billRequested`.
  - Se mantienen `requestBill`, `reopenBill`, `moveToTable`, zonas, reservas y eventos de mesa de wip.
- **Infra:**
  - catalog se publica en `127.0.0.1:4002` (lo usa A13);
  - el `package.json` raíz reúne los scripts y dependencias de las dos ramas, incluido `packageManager`;
  - el cliente Prisma de identity y catalog se regenera con `prisma generate` y sigue versionado;
  - los `*.tsbuildinfo` salen del índice;
  - `PRODUCT.md` parte del de wip, añade las capacidades de main que sobreviven y quita las referencias a Lima & Tinta y a la "decisión abierta del dashboard"; `DESIGN.md` se queda como en wip.
- **Stack local de la integración:**
  - Un `docker-compose.override.yml` **sin versionar** (en `.git/info/exclude`) en el worktree renombra los `container_name` a `resto-int_*`, para no chocar con los contenedores parados de wip y de `resto-main-test`.
  - El `.env` se copia del proyecto y tampoco se versiona.

## Línea de migraciones Prisma

| Servicio | Orden (todas con `migrate deploy`) |
|---|---|
| identity | `20261006190000_init_identity`, `20261014225751_tenant_settings`, `20261021203000_add_waiter_monitor_roles`, `20261021204500_add_cashier_monitor_kind_invoice_mode` y `20261026200000_add_disabled_user_status` |
| catalog | `20261006190000_init_catalog`, `20261014160000_add_check_constraints`, `20261014180000_add_prep_time_and_sort_indices` y `20261021213000_add_category_destination` |
| ordering | `20261006185824_init_ordering`, `20261014160000_add_check_constraints`, `20261014180000_add_order_sla_notes_history`, `20261021213000_add_destination_and_invoice_fields`, `20261109150000_order_cancel_reason` y la nueva de la fence (S9), con timestamp posterior a `20261130` |

- **BD vacía:** `migrate deploy` limpio en los 3 servicios.
- **BD de wip:** `migrate deploy` aplica `add_disabled_user_status` y la migración de la fence. No hace falta `resolve`.
- **BD de main:** `migrate deploy` aplica las migraciones de wip aunque tengan un timestamp anterior a la última aplicada.
  - Antes, comprobar con `prisma migrate status`.
  - Riesgo: los CHECK de catalog y ordering validan las filas existentes. Si alguna fila los incumple, se corrigen los datos en la copia y se documenta.
- Nunca usar `migrate dev` sobre estas BDs.
- No se edita ninguna migración ya aplicada en alguna BD, porque cambiaría su checksum.

## Consecuencias

- La rama integrada sustituye a las dos líneas. El push y el PR a `main` los decide el usuario después de la verificación de claude.
- Cambia el comportamiento para usuarios de wip: STAFF, WAITER y MONITOR ya no cancelan órdenes; WAITER pierde `bill-reopen` y reservas a través de la gateway (en la práctica ya recibía 403); CASHIER ya no mueve mesas; MONITOR ya no lista mesas; no se pueden crear ADMIN.
- Cambia el comportamiento para usuarios de main: el dashboard vuelve a la línea Suite; `/mesas` pasa a vivir en `/dashboard`; Pagos sale del menú; STAFF ve Resumen y Mesas.
- `pnpm -r run test` deja de necesitar el stack Docker, porque los tests de contrato pasan al harness. Por eso A1 y A10 se redefinen en `brain/Equipo/Verificacion.md`, en la sección de este hilo.

## Adenda (2026-12-04): decisiones tomadas durante la ejecución

- **Sesión explícita del personal:** la gateway borra el `x-session-id` que manda el cliente. A, M, S y W fijan la sesión con `body.sessionId` o `?sessionId=`. C, MON y CU reciben 403 (H2).
- **Modales del panel:** se anclan a la pantalla. Ningún contenedor que envuelva una página del panel puede llevar `backdrop-filter`, `filter` ni `transform`, porque ancla el `position: fixed` de sus hijos. Por lo mismo, un modal no se renderiza dentro de `BentoCard`. Se corrige así en lugar de con `createPortal`. En ejecución: plan `2026-12-04-0540-planner-a-agy.md`.
- **Script de estado de mesas en Redis:** vive en `services/session/scripts/migrate-table-status.mjs`.
