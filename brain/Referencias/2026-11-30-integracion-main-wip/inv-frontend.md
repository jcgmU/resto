# Investigación de merge — frontend, ui-components, raíz, brain/.team

Analista de solo lectura. Worktree: `C:/Users/jcgm1/Projects/resto-inv` (merge `--no-commit --no-ff origin/main` sobre `7334372`, sin tocar).
Base común `a2c0f09` (2026-10-11). `origin/main` = `fe0606a` (trabajo del 26-oct al 09-nov, hecho en otra máquina: macOS, notify por iMessage). `wip` = `7334372` (14-oct al 09-nov, Windows).
Versiones extraídas para leerlas: `scratchpad/v/*.{a2c0f09,origin_main,7334372}`; escaneo A4: `scratchpad/a4/`.

---

## 0. Resumen ejecutivo

1. Las dos ramas rediseñaron **la misma superficie del admin en direcciones incompatibles**: main sigue en **Lima & Tinta** (y un dashboard "vidrio" propio); wip migró todo a la línea **Suite** y **eliminó** los tokens `--bento-lima`, `--bento-tinta`, `--bento-papel` y `--bento-hueso`. Todo el código nuevo de main usa esos 4 tokens (≈180 usos) → tras el merge renderiza con variables CSS indefinidas (fondos transparentes, textos heredados). `pnpm check:a4` **no lo detecta** (solo busca hex), pero sí falla por `dashboardStyles.ts` (10 hex) y eso rompe también `pnpm test:ui`/A1 vía `packages/ui-components/test/a4-tokens.test.ts`.
2. **Modelo de datos de mesas divergente**: main = `status: 'active'|'inactive'|'deleted'` + baja lógica + endpoints por lote; wip = `AVAILABLE|OCCUPIED|RESERVED|DISABLED` + zonas obligatorias + capacidad + reservas + borrado físico con 409. Los componentes de `/mesas` de main, contra la API de session de wip, mostrarían **todas las mesas como "Deshabilitada"** (`status !== 'active'`) y su alta en lote fallaría (wip exige `zoneId`).
3. **Modelo de roles divergente**: main = ADMIN/MANAGER/STAFF (+ estado DISABLED, editar rol, desactivar, reset y cambio de contraseña). wip = + WAITER/CASHIER/MONITOR (+ monitorKind, terminales, invoiceMode DIAN), pero sin editar/desactivar/reset/cambio de contraseña. Matriz de acceso de STAFF **contradictoria** y los tests de cada rama la fijan en sentido opuesto.
4. Hay **roturas silenciosas sin conflicto textual**: `test/tables.flow.test.tsx` se auto-fusionó y usa `TablesPage` sin importarlo (archivo entero rojo); `brain/Equipo/Protocolo.md` y `Comandos.md` se auto-fusionaron con el planificador de main; el harness de main (`pnpm test:hardening`, CI) espera `GET /health` del gateway con `status: 'ok'`, pero el gateway fusionado (de wip) responde `{status:'live'}` → el harness se cuelga hasta timeout.
5. La CI de main **no pasaría contra wip** tal cual: `pnpm -r run test` de wip incluye tests de contrato que exigen Postgres/Redis del Docker (A10) y en el runner no hay stack; además el gate A4 y el health del gateway.

---

## 1. Inventario

### 1.1 Conflictos textuales en mi alcance (`git diff --name-only --diff-filter=U`)
- apps/admin-dashboard: `src/app/(panel)/PanelShell.tsx`, `(panel)/ajustes/page.tsx`, `(panel)/checkout/page.tsx`, `(panel)/dashboard/page.tsx`, `(panel)/mesas/page.tsx`, `src/components/checkout/index.tsx`, `src/lib/api.ts`, `test/panel.layout.test.tsx`, `test/panel.routes.test.tsx`.
- Raíz: `package.json`, `docker-compose.yml`, `PRODUCT.md` (AA), `.claude/skills/team-resume/SKILL.md` (AA), `.team/team.toml`, `brain/Equipo/Verificacion.md`, `brain/Estado/STATE.md`.
- packages/ui-components: **sin conflictos** (main no lo tocó). client-pwa: **sin conflictos** (main no lo tocó).
- (Fuera de mi alcance pero con impacto frontend: `packages/shared-types/src/{identity,session}/{dtos,ports}.ts`, `services/session/**/tables.routes.ts`, `TableUseCases.ts`, `services/identity/src/app.ts`, `InviteUser.ts`, gateway `routeTable.ts`.)

### 1.2 Auto-fusionados que ambas ramas tocaron (riesgo semántico)
| Archivo | Qué pasó | Riesgo |
|---|---|---|
| `apps/admin-dashboard/test/tables.flow.test.tsx` | Se juntaron los tests 1–11 de wip (Mesas dentro de `/dashboard`) con los 12–17 de main (U9 lote). Los de main llaman `render(<TablesPage />)` (líneas 572, 630, 692, 744, 803, 861) pero el import que quedó es `MesasPage` de wip. | **Alto**: error de TS → suite entera roja. |
| `.gitignore` | wip ignora `.agent/` y `.claude/`; main añade `*.tsbuildinfo`, `__pycache__`, `.team/guard/blocked.log`, `.team/notify.local`. | wip tiene **versionados** `apps/admin-dashboard/tsconfig.tsbuildinfo` y `apps/client-pwa/tsconfig.tsbuildinfo` (seguirán trackeados pese al ignore → hay que `git rm --cached`). `.claude/` ignorado, pero main **añade** `.claude/settings.json` versionado (hooks). |
| `brain/Equipo/Protocolo.md`, `Comandos.md`, `AGENTS.md`, `03_Oleadas/Estado_MVP.md` | Solo main los cambió → entran tal cual: planificador = `planner` (Claude). | Medio: coherencia con `team.toml` (ver §4). |

### 1.3 Nuevos de main que dependen de APIs que wip cambió
| Archivo de main | Depende de | Estado tras merge |
|---|---|---|
| `src/components/mesas/*` (11 archivos), `src/lib/tablesApi.ts` | `/v1/tables/batch` (POST/PATCH), `/v1/tables/batch/delete`, `PATCH /v1/tables/:id` vía use case, `status 'active'/'inactive'/'deleted'` | Choca con el modelo wip (§2.2). Además usan tokens Lima & Tinta. |
| `src/lib/auth.ts` | JWT con `role` ∈ ADMIN/MANAGER/STAFF | `getUserRole` devuelve `null` para WAITER/CASHIER/MONITOR y `isRouteAllowedForRole(null)` **devuelve true** ("permitir por defecto") → si se usa como guard, los roles de terminal entran a todo el panel. Coexiste con la carpeta `lib/auth/` de wip (`lib/auth/logout.ts`): funciona por resolución de módulos, pero es confuso. |
| `ApiClient.listTeam/createTeamMember/updateTeamMember/setTeamMemberActive/resetTeamMemberPassword/changePassword` (en `lib/api.ts`) | Endpoints de identity de main (`PATCH /identity/users/:id`, `/disable`, `/enable`, `/reset-password`, `/auth/change-password`) | **No existen en identity de wip**; además la regla anti-conflicto de wip (handoff `2026-10-14-1426-kimi-a-agy.md`) prohíbe editar `lib/api.ts` → moverlos a `lib/api/team.ts`. |
| `src/components/dashboard/dashboardStyles.ts` | Paleta propia en hex (`#1c1e18`, `#d3e57a`, …) | 10 violaciones A4. |
| `test/checkout.concurrency.test.tsx` | `ConfirmPaymentButton` con props `loading`/`sessionId`, página de checkout de main | El `ConfirmPaymentButton` de wip no tiene esas props → error de TS; selectores/flujo distintos. |
| `test/api.refresh.test.ts` (auto-fusionado, solo main) | Refresh por "generaciones" de main | Pasa solo si `api.ts` conserva el núcleo de main. |
| `test/api.team.test.ts`, `test/ajustes.team.test.tsx` | Métodos estáticos de `ApiClient` y pestañas Equipo/Mi Contraseña | Rotos si se toma ajustes/api de wip. |

---

## 2. Conflictos funcionales de producto

### (1) Equipo (main) vs Empleados en /ajustes (wip) — **DECISIÓN DEL USUARIO**
| | main | wip |
|---|---|---|
| Roles creables | MANAGER, STAFF | WAITER, CASHIER, MONITOR (+monitorKind cocina/bar), MANAGER ("Encargado") |
| Operaciones | listar, crear con contraseña inicial, **cambiar rol, desactivar/reactivar (estado DISABLED), restablecer contraseña**, **"Mi contraseña"** para todos | listar, crear; **modo de facturación simple/DIAN** (`/v1/tenant/settings`) |
| Visibilidad | pestaña Equipo solo ADMIN; MANAGER/STAFF solo "Mi contraseña" | toda la página; STAFF redirigido fuera de /ajustes |
| Flag | `table-qr` (true por defecto) | **`multi-language` (false por defecto)** → en demo/producción `/ajustes` muestra "Próximamente" (bug latente de wip: ni `start-demo.mjs` ni `.env.example` lo encienden) |
| API front | métodos en `ApiClient` | `ApiClient.request` directo + `lib/api/settings.ts` |
| Backend | endpoints de gestión + `ChangePassword` | `InviteUser` con 6 roles, settings de tenant |

Opciones:
- **A (recomendada)**: una sola sección "Equipo" con la UX de main (tabla + modales de rol/desactivar/reset + pestaña "Mi contraseña") ampliada a los roles de wip (WAITER/CASHIER/MONITOR + monitorKind) y con la tarjeta de facturación DIAN de wip como pestaña aparte ("Facturación"). Helpers en `lib/api/team.ts` (respeta la regla anti-conflicto). Quitar el `FeatureGuard multi-language` (o usar un flag propio encendido). Requiere fusionar en identity los endpoints de main con el set de roles de wip y el estado DISABLED en `UserStatus`.
- B: quedarse con wip y reimplementar después desactivar/reset/cambio de contraseña (se pierden 15 tests de main y funcionalidad de seguridad ya hecha).
- C: quedarse con main y perder roles de terminal/DIAN (rompe terminales, monitores y gating de wip) — no viable.

Preguntas al usuario: ¿STAFF sigue siendo un rol creable o queda como legado (sustituido por WAITER/CASHIER/MONITOR)? ¿MANAGER puede gestionar el equipo o solo ADMIN (main: solo ADMIN)? ¿Todos los roles (incluidos los de terminal) pueden cambiar su contraseña desde su terminal?

### (2) /mesas de main (lotes, QR, editar) vs /dashboard de wip que absorbió Mesas — **DECISIÓN DEL USUARIO**
- main: `/mesas` reconstruida (lista/mapa, crear una o en lote por prefijo/cantidad o etiquetas, selección múltiple, activar/desactivar/editar/eliminar en lote con resultado parcial, QR con rotación, gating ADMIN/MANAGER para mutar, sondeo 5 s) + baja lógica `deleted`.
- wip: `/mesas` redirige a `/dashboard` ("Resumen y Mesas"): plano por **zonas**, **capacidad**, estados AVAILABLE/OCCUPIED/RESERVED/DISABLED, **reservas** (crear/sentar/cancelar), ocupar (`staff-open`), cobrar y liberar, crear/editar/eliminar **individual**, QR, gestión de zonas, modo de operación y SLA, realtime por eventos. Sin acciones por lote.
- Incompatibilidades técnicas: estado `'active'` vs `'AVAILABLE'`; `zoneId` obligatorio en wip (el lote de main no lo envía); borrado lógico vs físico (+409 por sesión o reserva); `GET /v1/tables` de wip ya devuelve el estado efectivo y main lo recalcula con `/v1/sessions?status=active`.

Opciones:
- **A (recomendada)**: mantener la arquitectura de información de wip (un solo "Resumen y Mesas", `/mesas` redirige) e **incorporar las acciones por lote de main como "modo gestión"** dentro del plano del dashboard: selección múltiple, `BulkActionBar`, `CreateTablesBatchModal` con selector de zona + capacidad, `BatchEditModal`, borrado en lote. Reescribir `useTablesData`/`getTableStatusInfo` sobre el `TableStatus` de wip y reestilizar a Suite. Backend: endpoints batch de main adaptados a zonas y al enum de wip.
- B: restaurar `/mesas` como página de **configuración** (lotes, QR, zonas) y dejar `/dashboard` como vista **operativa**. Más simple de fusionar, pero contradice la decisión de wip (N19, referencia Suite) y duplica tarjeta/QR/edición.
- C: descartar el trabajo de mesas de main (se pierden 37 tests de U9 y el lote).
- Decisión de datos ligada: **¿borrado lógico (main) o físico con 409 (wip)?** Recomiendo lógico (preserva el histórico de pedidos/pagos referenciados por `tableId`), con el 409 de wip como regla previa.

### (3) Dashboard rediseñado de main (COP, mapa) vs dashboard Suite de wip — **DECISIÓN DEL USUARIO**
- main (`dashboard/page.tsx`, 333 líneas + `dashboardStyles.ts`): grilla de "vidrio mate" con paleta propia hex (ink `#1c1e18`, lima `#d3e57a`, ámbar), gráfico de ingresos de 7 días con **datos de ejemplo** rotulados (tras flag `analytics`, apagado por defecto), mapa de mesas libre/ocupada/pidió cuenta/llamó al mesero, accesos de inventario "Pronto". Nació porque, según el PRODUCT.md de main, "al usuario no le gusta el dashboard actual" (el Lima & Tinta, **no el Suite**: main nunca vio Suite). Los mocks de `.impeccable/mocks/decision` plantean otra estética todavía ("Soft Minimalist, hueso, coral").
- wip (3106 líneas): Suite, KPIs reales (ocupación, disponibilidad, SLA), conmutador de modo Híbrido/Solo meseros, plano por zonas con acciones, reservas del día, brief operativo, `formatCOP`, KpiValue neutro, realtime.
- **Recomendación**: base wip (superconjunto funcional, cumple A4 y la ADR Suite); descartar `dashboard/page.tsx` y `dashboardStyles.ts` de main. Rescatables como ideas, no como código: los estados "pidió la cuenta" y "llamó al mesero" en el mapa (wip ya tiene `billRequested` y llamadas en el brief) y la tarjeta de ingresos COP **solo** con datos reales (main usa datos de ejemplo; choca con "solo datos reales" de ambos PRODUCT.md). Los mocks de `.impeccable/mocks` pueden quedar como documentación o eliminarse.
- Pregunta al usuario: ¿la línea Suite es definitiva para el dashboard o quiere retomar la exploración de main?

### (4) Checkout endurecido (main) vs checkout de wip — decisión técnica (sin elección de producto)
- main: contra condiciones de carrera (generación monotónica de solicitudes, `AbortController`, conjunto de sesiones pagadas, descarte de respuestas o errores tardíos A→B→A, snapshot inmutable al confirmar), `ConfirmPaymentButton` con `loading`/`sessionId`, `aria-busy`, "Procesando...", anti doble clic, filtro de mesas `deleted`, alerta con "Reintentar". 10 tests (`checkout.concurrency`) + H11/HM1 de la verificación.
- wip: funcionalidad de producto — `lib/api/checkout.ts` (`parseCheckoutError`, mensajes amigables), **409 `ORDERS_NOT_DELIVERED` con lista de pendientes + override `closePendingOrders` solo admin/manager** (rol leído de `resto_user`), `billRequested`, liberar mesa (`ReleaseTableModal`), efectivo/tarjeta (ambas ramas tienen CASH y CARD), estado de factura DIAN + reintento, `?session=` autoselección, realtime, logout. **No tiene** las protecciones de concurrencia de main (handleSelectSession/handleConfirmPayment sin generación ni abort ni guard de doble envío).
- **Recomendación**: base wip + portar el endurecimiento de main a esa estructura (generación/abort en `handleSelectSession`, snapshot + ref de "procesando" en `handleConfirmPayment` y en la ruta del override, props `loading`/`sessionId` en el `ConfirmPaymentButton` de wip). Adaptar `checkout.concurrency.test.tsx` a la página de wip (los nombres de los tests sirven como especificación). Si se adopta el borrado lógico, añadir el filtro `deleted`. Riesgo: sin esto se pierde la protección contra doble cobro que el backend de main también refuerza.

### (5) Línea gráfica: ¿main usa Suite o Lima & Tinta? — **main usa Lima & Tinta**; confirmar Suite: **DECISIÓN DEL USUARIO (ratificar)**
- `packages/ui-components/src/bento/tokens.ts` de main = base (Lima & Tinta: `--bento-accent:#D7F35C`, `--bento-tinta`, `--bento-lima`, `--bento-papel`, `--bento-hueso`). En wip estos 4 tokens **no existen**.
- Usos de esos tokens en archivos de main que entran o compiten en el merge: ajustes 23, BatchEditModal 17, mesas/page 16, EditTableModal 13, CreateTablesBatchModal 12, TableCard 11, DeleteTablesDialog 10, BulkActionBar 8, QrModal 8, checkout/index 8, CreateTableModal 7, PanelShell 2, checkout/page 2.
- **`pnpm check:a4` contra el código de main** (script de wip con tokens de wip, reproducido en `scratchpad/a4/scan.mjs`): solo `components/dashboard/dashboardStyles.ts` → **10 violaciones** (y `client-pwa/src/app/layout.tsx:30 #ECEEE6` en la versión de main, que en wip ya está corregido). Los componentes de mesas pasan A4 **porque usan `var(--bento-lima)` sin fallback hex**: el validador no detecta tokens inexistentes → rotura visual silenciosa.
- Como `packages/ui-components/test/a4-tokens.test.ts` ejecuta el script, si sobrevive `dashboardStyles.ts` se cae `pnpm test:ui` y A1.
- Las props de `@packages/ui-components` que usa main (BentoCard, TabsPill, StatusChip, ModalConfirm, Toast, KpiValue, SidebarRail, PageHeader…) no cambiaron de firma en wip → compila; el problema es visual. Ojo: wip cambió `TabsPill aria-controls` a `tab.panelId || undefined` (tests de main que comprueben `tabpanel-*` podrían fallar).
- Recomendación: Suite como única línea; reestilizar todo lo que entre de main sustituyendo lima/tinta/papel/hueso por tokens Suite (`--bento-primary`, `--bento-accent-strong`, `--bento-card-bg-solid`, `--bento-status-*`). Opcional: ampliar `check-a4-tokens.mjs` para que falle con `var(--bento-x)` no definido en `BENTO_TOKENS` (lo habría detectado). No recomiendo un shim de alias (perpetúa la paleta vieja).

### (6) Navegación PanelShell y gating por rol — **DECISIÓN DEL USUARIO (matriz STAFF)**
| | main | wip |
|---|---|---|
| Shell | rail Lima & Tinta, NAV base: Dashboard, Menú, **Mesas**, KDS, Checkout, **Pagos**, Ajustes | rail oscuro flotante Suite + panel interior; NAV: Resumen y Mesas, Monitor de Cocina, **Terminal de Meseros**, Gestión del Menú, Checkout, Ajustes (sin Mesas ni Pagos) + Cerrar sesión |
| Fuente del rol | JWT (`lib/auth.ts`) | `localStorage.resto_user` (escrito al hacer login) |
| STAFF | ve solo KDS, Mesas, Checkout; `/dashboard` y demás → tarjeta **"Sin permiso"**; `/ajustes` permitido para su contraseña | puede `/dashboard`, `/kds`, `/meseros`, `/checkout`; `/menu` y `/ajustes` → **redirige a /kds** |
| Roles de terminal | no existen (y `isRouteAllowedForRole(null)` = permitido) | WAITER→`/terminal-mesero`, CASHIER→`/terminal-caja`, MONITOR→`/monitor` |
| Tests | `panel.layout` U8 (3 tests) | `panel.layout` U3/U7 (4 tests) + `gating.test.tsx` (6) |

Los tests se contradicen literalmente (main: "STAFF a /dashboard muestra Sin permiso"; wip: "STAFF puede abrir /checkout y /dashboard sin redirigir").
- **Recomendación**: shell de wip; rol tomado del **JWT** (extender `getUserRole` a los 7 roles y que un rol desconocido **deniegue**), `resto_user` solo para mostrar el nombre; mantener las redirecciones de wip para los roles de terminal; para rutas prohibidas, elegir un único patrón (redirección de wip o "Sin permiso" de main). Mover `lib/auth.ts` a `lib/auth/roles.ts`.
- Pregunta al usuario: ¿qué ve STAFF? (a) matriz de main (KDS/Mesas/Checkout + su contraseña), (b) matriz de wip (todo salvo Menú y Ajustes), (c) STAFF desaparece en favor de WAITER/CASHIER/MONITOR. ¿Vuelve "Pagos" al menú? (wip lo quitó; la página sigue siendo un "Próximamente").

### (7) PRODUCT.md / DESIGN.md duplicados — **DECISIÓN DEL USUARIO (menor)**
- `PRODUCT.md` (AA): el de main describe el panel en Lima & Tinta, roles ADMIN/MANAGER/STAFF, "decisión abierta" sobre el dashboard y el lote de mesas con baja lógica. El de wip describe Suite como autoridad inmutable, terminales, KDS con SLA, modo híbrido/solo meseros, COP, `check:a4`, `active→billRequested→closed`.
- `DESIGN.md`: solo wip (raíz + `apps/admin-dashboard/DESIGN.md` + `apps/client-pwa/DESIGN.md` + `.impeccable/design.json`); main no tiene DESIGN.md (solo `apps/admin-dashboard/.impeccable/mocks/**`). No hay choque de archivo, pero los mocks de main contradicen DESIGN.md.
- **Recomendación**: PRODUCT.md de wip como base, añadiendo de main las capacidades que sobrevivan (lote de mesas, gestión de equipo, cambio de contraseña, principios "lo urgente primero" y "solo datos reales") y borrando "Lima & Tinta vigente" y "decisión abierta del dashboard" si el usuario ratifica Suite. DESIGN.md queda el de wip.

---

## 3. Infraestructura

### 3.1 `package.json` (raíz)
- main añade `"packageManager": "pnpm@9.15.9"` y `test:hardening`.
- wip añade `check:a4`, `seed:demo`, `demo`, `test:e2e` y devDeps `@eslint/js`, `eslint@10`, `typescript-eslint`, `socket.io-client`.
- **Resolución**: unión de ambos (sin conflicto semántico). `pnpm-lock.yaml` solo lo cambió wip (lockfileVersion 9.0, compatible con pnpm 9.15.9) → con la unión de devDeps, `--frozen-lockfile` debería pasar; verificarlo.

### 3.2 `docker-compose.yml`
- Único choque: catalog. main pasa de `ports: "4002:4002"` a `expose: "4002"` (no publicado); wip lo publica en loopback `127.0.0.1:4002:4002`. Todo lo demás de wip entra sin choque: loopback en todos los puertos salvo el gateway, `INTERNAL_SHARED_SECRET`, `MIN_ADMIN_PASSWORD_LENGTH`, `SESSION_TTL_SECONDS`, `IDENTITY_/ORDERING_INTERNAL_URL`, volumen `catalog_uploads`, healthcheck `/health/live`.
- `container_name` idénticos en ambas (`resto_postgres`, `resto_redis`, `resto_identity`, …) → sin conflicto de nombres. El compose del harness de main (`infra/test/docker-compose.yml`) **no** usa `container_name`, usa proyecto efímero y puertos `0:` → convive con el stack de desarrollo.
- **Recomendación**: versión wip; para catalog, `127.0.0.1:4002:4002` (lo usan `.env.example` `CATALOG_SERVICE_URL=http://localhost:4002` y el chequeo A13 de wip, que hace curl directo a 4002 para comprobar el 401 interno). El objetivo de main (no exponer catalog fuera del host) ya lo cumple el loopback. Decisión técnica.

### 3.3 CI de main (`.github/workflows/ci.yml`) contra wip: **no pasaría sin cambios**
1. `pnpm -r run test`: wip incluye en la suite por defecto `test/contract/**` (identity, catalog, ordering, session) contra Postgres/Redis **reales** del Docker y "fallan si el stack está caído" (A10). En el runner no hay stack en ese paso → rojo. Opciones: mover los contract de wip al esquema `test-real/` + `jest.real.config.js` de main (y que los corra el harness) **o** levantar servicios en la CI antes del paso. Recomiendo lo primero (aislamiento del harness, sin tocar datos del usuario).
2. `packages/ui-components/test/a4-tokens.test.ts` falla si queda `dashboardStyles.ts`.
3. `pnpm test:hardening`: `waitForHttp` exige `body.status === 'ok'` en el `/health` de cada servicio; el **gateway fusionado** (de wip, `services/gateway/src/app.ts` sin conflicto) responde `{status:'live'}` → timeout. Además la comprobación de agregación (línea ~451) espera `status:'ok'` en `/health`; en wip la agregación vive en `/health/ready`. Hay que ajustar el harness (`/health/ready` o aceptar `live`).
4. El harness no exporta `INTERNAL_SHARED_SECRET` ni `IDENTITY_INTERNAL_URL`/`ORDERING_INTERNAL_URL`: los middlewares de wip tienen un "escape dev" (permiten sin secreto si `NODE_ENV≠production`), así que no se rompe, pero **no se ejerce** el límite de confianza interno (A13); y ordering de wip consulta settings en identity (verificar el fallback a 18 min con puerto aleatorio).
5. `pnpm --filter ./apps/* build` (`next build` de las dos apps) debe compilar con los tipos fusionados (`UserStatus` sin `DISABLED` en wip, `TableStatus` nuevo; el `TableItem` local de main usa `status: string` y compila).
6. `.github/hooks/impeccable.json` y `.codex/hooks.json` no afectan a la CI.

### 3.4 Guard hooks (`.claude/settings.json`, `.codex/hooks.json`, `.team/guard/*`, `.team/notify.sh`) — **DECISIÓN DEL USUARIO**
- main activa un hook `PreToolUse` para Claude y Codex: `python3 .team/guard/guard.py` bloquea con exit 2 comandos destructivos (git reset --hard, clean, checkout --, restore, push --force, branch -D, stash drop, DROP/TRUNCATE, `docker compose down -v`, `prisma migrate reset`, …), y un hook `Notification` → `notify.sh` (iMessage con `osascript`/`shasum`, solo macOS).
- En esta máquina `python3` es el alias de Microsoft Store ("Python was not found") y `python` es `C:/Python314/python` → el guard **no protegería** (el error no es exit 2, así que no bloquea) y cada Bash dejaría ruido; `notify.sh` fallaría siempre.
- wip ignora `.claude/` en `.gitignore`, pero el merge **versiona** `.claude/settings.json` → los hooks quedarían activos para todo el equipo en esta carpeta. Es configuración de permisos y hooks de agentes: lo decide el usuario. Propuesta: aceptarlos con comando portable (`python` o `py -3` en Windows, o un wrapper `.team/guard/guard.sh` que elija intérprete) y `notify.sh` condicionado a macOS; o no versionar `.claude/settings.json` y dejarlo en `settings.local.json` de cada máquina.

### 3.5 `brain/` y `.team/` — propuesta: **wip manda + anexar main**
- `.team/team.toml`: main = planner `planner` (kind claude); wip = sigue `kimi` en el bloque, con comentarios de "planificador TEMPORAL = agente Herdr `planner`", agy 1.4.0 y otro `last_session_id`. **Además el repo vivo tiene cambios sin commitear** en `.team/team.toml`, `brain/Equipo/Fichas/agy.md`, `brain/Estado/STATE.md` y un handoff nuevo `brain/Handoffs/2026-11-30-1310-claude-a-planner.md` que el worktree (basado en 7334372) **no** incluye → resolver `team.toml`/`STATE.md` sobre la versión del working tree, no sobre 7334372. Cambiar roles en `team.toml` lo decide el usuario (regla del skill: "team.toml manda").
- `brain/Equipo/Protocolo.md` y `Comandos.md`: se auto-fusionaron con la versión de main (Planificador = `planner`/claude). Si `team.toml` final dice otra cosa, quedan incoherentes → revisar a mano.
- `brain/Estado/STATE.md`: tomar wip (o el working tree) y anexar como historial las líneas de main de los días 26–27-oct (hardening-p1 R1–R7, mesas-lote R1) en una subsección "Rama main (fusionada el …)".
- `brain/Equipo/Verificacion.md`: unión — de wip, A1–A14, M1 Suite, M8/M9, tabla R/U/N; de main, añadir la sección `hardening-p1` (H0–H14, HM1–HM3, punto de control) y la nota de A2 (coordinar `next dev`). Reescribir H11 (apunta a `test/api.refresh.test.ts` y `checkout.flow`) y H1/H13 según cómo quede la CI.
- `.claude/skills/team-resume/SKILL.md` (AA): wip es más completo (precondición Herdr, relanzar agentes por kind, versión y salud, checkpoint) y es la versión explícitamente "versionada para cualquier máquina" → tomar wip; de main solo vale el paso "contrastar lo declarado con git/agentes" (ya implícito).
- Archivos nuevos de main sin choque (entran tal cual): 27 handoffs `brain/Handoffs/2026-10-26-*`/`2026-10-27-*`, 4 `brain/Verificaciones/*`, `brain/Backlog/hardening-p1.md`, `brain/Decisiones/2026-10-26-hardening-ordering.md`, `brain/Equipo/Fichas/codex.md`, `planner.md`. Ojo: main añade también una carpeta `second-brain/` (otra bóveda de Obsidian) que duplica el propósito de `brain/` → decidir si se conserva (recomiendo no fusionarla o archivarla).

---

## 4. Tests afectados y riesgo de rotura

| Test | Rama | Riesgo tras merge | Motivo |
|---|---|---|---|
| `test/tables.flow.test.tsx` | ambas (auto-fusionado) | **Rojo seguro** | `TablesPage` no importado (tests 12–17); además 1–11 esperan Mesas en `/dashboard` y 12–17 esperan la `/mesas` de main. |
| `test/panel.layout.test.tsx` | conflicto | Rojo (contradicción) | STAFF: main vs wip opuestos; main espera enlaces `/mesas` y `/pagos`; wip espera 6 ítems Suite. |
| `test/panel.routes.test.tsx` | conflicto | Rojo (contradicción) | Dashboard: main espera `.glass`, "Mapa de mesas", `.tbl[data-state]`, "Datos de ejemplo", "2.847.500", 3×"Pronto"; wip espera BentoCard Suite. Ajustes: main flag `table-qr` + "Gestión de Equipo" + `ApiClient.listTeam`; wip flag `multi-language` + "Equipo de Trabajo" + roles de terminal. |
| `test/ajustes.team.test.tsx` (9) | main | Rojo si se toma ajustes de wip | Espera pestañas Equipo/Mi Contraseña y métodos de `ApiClient`. |
| `test/api.team.test.ts` (6) | main | Rojo si los métodos se mueven a `lib/api/team.ts` | Ajustar los imports. |
| `test/api.refresh.test.ts` (10) | main (auto) | Depende de `api.ts` | Requiere el refresh por generaciones de main. |
| `test/auth.refresh.concurrency.test.ts` (3) | wip | Depende de `api.ts` | Requiere `getValidAccessToken` (lo usan `kds/page.tsx` y `lib/api/menu.ts`). |
| `test/checkout.concurrency.test.tsx` (10) | main | Rojo (TS + estructura) | Props de `ConfirmPaymentButton`; página de wip distinta. |
| `test/checkout.flow.test.tsx`, `checkout.test.tsx` | wip | Riesgo si se porta el endurecimiento | Validar override D2 y DIAN tras añadir guards. |
| `test/BulkDeleteMesas`, `CreateTablesBatchModal`, `EditTableModals`, `tablesApi` (37) | main | Verdes aislados (mockean `tablesApi`); rojos de integración si cambia el contrato (zoneId, estados) | `useTablesData` (sondeo 5 s, `status==='active'`) choca con wip. |
| `test/dashboard.test.tsx`, `gating.test.tsx`, `terminal.waiter`, `waiter.flow`, `kds.*`, `menu.flow` | wip | Bajo si se toma el shell y el dashboard de wip | — |
| `packages/ui-components/test/a4-tokens.test.ts` | wip | **Rojo** si entra `dashboardStyles.ts` | 10 hex. |
| `packages/ui-components/test/bento.test.tsx` | wip | Bajo | main no tocó ui-components. |
| `pnpm lint` (ESLint real de wip) | wip | Bajo | `no-explicit-any` es `warn`; el código de main usa mucho `any` → avisos, no errores. |
| `pnpm test:hardening` / CI | main | **Rojo** | Health del gateway `live`≠`ok`; contract tests de wip sin stack en `pnpm -r run test`. |

---

## 5. `lib/api.ts` (conflicto) — propuesta técnica
Ambas ramas reescribieron por separado la coordinación del refresh:
- main: generación de auth (`_authGeneration`) que invalida refresh en vuelo ante logout o nuevo login, una promesa compartida, reintento de 401 tardío con el token ya rotado, error anidado `{error:{code,message,details}}` → `error.details`; + 6 métodos de equipo.
- wip: `getValidAccessToken(forceRefresh)` con detección de JWT expirado (lo usa el socket del KDS y las subidas del menú), persistencia de `resto_user` en login/register y borrado en `clearAuth`, `error.data` (lo usa `lib/api/checkout.ts`) y parseo de error con string anidado.

Resolución sugerida (la hace quien tenga asignado explícitamente `lib/api.ts`): núcleo de main + `getValidAccessToken` reimplementado sobre la promesa y la generación de main + `resto_user` + `error.data` **y** `error.details`; los métodos de equipo, a `lib/api/team.ts`. Debe dejar verdes `api.refresh` (10) y `auth.refresh.concurrency` (3).

---

## 6. Lista de DECISIONES DEL USUARIO
1. **Línea gráfica**: ¿Suite definitiva (descartar el dashboard vidrio y los mocks de main)?
2. **Mesas**: ¿un solo "Resumen y Mesas" con modo gestión por lotes (recomendado) o restaurar `/mesas` como página de configuración? ¿Borrado lógico (recomendado) o físico?
3. **Roles**: ¿STAFF sigue siendo creable o se sustituye por WAITER/CASHIER/MONITOR? ¿Qué ve STAFF en el panel? ¿MANAGER gestiona el equipo?
4. **Equipo/Ajustes**: confirmar la fusión (UX de main + roles y DIAN de wip) y quitar el flag `multi-language` que oculta /ajustes.
5. **Pagos en el menú**: ¿vuelve (main) o sigue fuera (wip)?
6. **Hooks de agentes**: ¿versionar `.claude/settings.json` con guard/notify (adaptados a Windows) o mantener `.claude/` fuera del repo?
7. **team.toml/planificador** y la carpeta `second-brain/` de main.
8. **Estrategia de tests reales en CI**: contract de wip al harness `test-real` de main (recomendado) o levantar el stack en la CI.
