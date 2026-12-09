rlv1796673849795

## Objetivo
Ejecutar como **EJECUTOR** (`agy` en Herdr, pane `w4:p2`) los planes de corrección y restauración del proyecto `resto` (`C:\Users\jcgm1\OneDrive\Desktop\Resto\Resto` para `brain/` y `C:\Users\jcgm1\Projects\resto-integracion` como worktree de código), siguiendo `brain/Equipo/Protocolo.md` y ejecutando siempre en modo multi-agente (oleadas en paralelo con `invoke_subagent` según la tabla del plan y los niveles de modelo de `brain/Equipo/Fichas/agy.md`: `pro` para potente, `inherit` para estándar, `flash` para ligero).

### Instrucciones y reglas vigentes del usuario
- **Demo en vivo corriendo desde `C:\Users\jcgm1\Projects\resto-integracion`:** puertos 3000, 3001, 4000, 5432, 6379, stack Docker `resto-int`. **NO** apagarla ni tocar sus contenedores, volúmenes o datos; **NO** correr `pnpm demo`, `docker compose down` ni `seed`; al terminar cualquier trabajo dejar `pnpm build` compilado para que la demo no quede rota.
- **Permisos y sandbox (`~/.gemini/config/hooks/resto-allow.mjs`):** usar comandos en forma simple `Set-Location "<carpeta>"; <comando>`, sin variables PowerShell (`$...`), sin `try` y sin redirecciones a archivo (`>`, `2>&1`); para acortar salida usar `| Select-Object -Last N`. Nadie edita el hook. En Windows, los comandos hacia `C:\Users\jcgm1\Projects\resto-integracion`, Docker o `herdr` requieren `BypassSandbox: true` cuando el sandbox bloquea rutas fuera del workspace del vault.
- **Límites estrictos:** sin push ni PR (los publica `claude` tras aprobar); sin tocar `main`, las ramas `wip` ni `origin/feat/roles-y-monitor` (solo consulta con `git show`); nada de `brain/` en los commits (informes en `brain/` quedan sin commitear); nunca leer ni modificar `.env` reales; sin dependencias nuevas salvo aprobación explícita; sin borrar nada fuera del worktree salvo temporales propios; nunca correr `test:real` suelto (siempre `pnpm test:hardening` con `TZ=UTC` mediante `node -e "const {spawnSync}=require('child_process'); ..."`).
- **Cierre inmediato:** marcar el handoff recibido como `estado: hecho` al responder, actualizar `STATE.md`, entregar `ejecucion` solo al terminar todo y consultar a `planner` o `claude` por handoff (nunca al usuario).
- **Memoria engram:** siempre proyecto `resto`.

## Hecho
Todos los planes recibidos en esta sesión se completaron en TDD rojo → verde, con batería completa en verde y sus handoffs cerrados (`estado: hecho`):
1. **`monitor-nombre-mesa` (ronda 1, PR #9 fusionado):** commit `c62742d` en `fix/monitor-nombre-mesa` — `requireStaffRole` guarda rol en `res.locals.staffRole`, `GET /v1/tables` admite `MONITOR` devolviendo solo `{ tableId, label }` sin consultar sesiones ni reservas. Handoff `2026-12-04-1950-agy-a-planner.md`.
2. **`modal-base-y-clave` (rondas 1, 2 y 3, PR #10 fusionado):** 7 commits en `feat/modal-base-y-clave` (`40853ab`, `1d9cdb2`, `f3abdbe`, `b8c99dd`, `63a3c42`, `0f4f6e8`, `1102a80`) — `Modal`/`BottomSheet`/`useModalLock`/`Button` en `@packages/ui-components` (`framer-motion@^14.14.0`) con subentrada `@packages/ui-components/modal` para sacar `framer-motion` de la PWA (`111 kB` en menú), `ApiClient` 401 `INVALID_CREDENTIALS` sin refresh/logout, `ChangePasswordModal` en `TerminalShell` con `role="status"` y foco en `"Entrar de nuevo"`, migración de 3 modales de Ajustes y 2 de mesero (`dismissOnOutside={false}`), y cabecera móvil responsive en `TerminalShell` verificada 20/20 en Edge headless CDP. Handoffs `2026-12-04-2020`, `2026-12-04-2035` y `2026-12-04-2215-agy-a-planner.md`.
3. **`cabecera-terminales-movil` (ronda 1, PR #11 fusionado):** commit `cedf9c2` en `fix/cabecera-terminales` — cabecera móvil `< 768 px` en 2 líneas (`101 px` vs `153 px`) con clases CSS y `@media` (cero `!important`, `display: contents` en `.terminal-header-actions`, contenedor `nowrap` `terminal-auth-actions`), 30/30 PASS en Edge CDP y 0 diffs en 768/1280 px. Handoff `2026-12-04-2315-agy-a-planner.md`.
4. **`baja-mesa-reservas` (ronda 1, PR #12 fusionado):** commits `9f3f8a8` y `aa33a94` en `fix/baja-mesa-reservas` — `LUA_SOFT_DELETE_MANY` e `InMemoryTableRepository` ignoran reservas vencidas `> 2h` UTC y las pasan a `cancelled` al borrar la mesa; `RedisReservationRepository.save` atómico en Lua (`LUA_SAVE_RESERVATION`) validando mesa activa del tenant (200/200 iteraciones concurrentes en Redis real sin carreras). Handoff `2026-12-04-2345-agy-a-planner.md`.
5. **`caja-lista-mesas` (rondas 1 y 2, PR #13 fusionado):** commits `a73c925` (cherry-pick de `d7cf54d` con autor/mensaje originales y `session_unique_table.contract.test.ts` movido a `test-real/` usando `internalRequest`) y `a492788` (botones de sesión agrupados a `var(--bento-touch-target)` 44 px) en `fix/caja-lista-mesas`. Handoffs `2026-12-05-0018` y `2026-12-05-0042-agy-a-planner.md`.
6. **`ventas-del-dia` (ronda 1, PR #14):** commit `668f644` en `feat/ventas-del-dia` (`Based on 8f3c5f5.`) — ventas diarias en `BigInt` céntimos sin `decimal.js`, `RESTAURANT_TIMEZONE` en `ordering`, `PrismaSalesReportRepository` con `toFixed(2)`, `GET /v1/reports/sales/today` (admin/manager), `SalesSummary.tsx` con `BentoCard`/`KpiValue tone="neutral"` y flag `analytics: true` en `packages/ui-components/src/feature-guard/featureFlags.ts`. Handoff `2026-12-05-0200-agy-a-planner.md`.
7. **`tarjetas-estado` (ronda 1, bloqueada por decisión de animación en U4):** commit `d448572` en `fix/tarjetas-estado` (desde `feat/ventas-del-dia` `668f644`):
   - U1: `StatusCard.tsx` y bloque CSS copiados literal de `origin/feat/roles-y-monitor` (`46a1dad`) con crédito Uiverse MIT + `status-card.test.tsx`.
   - U2: migrados `dashboard/page.tsx`, `TableCard.tsx` (`TableCard` y `TableMapSlot`), `terminal-mesero/page.tsx` y `SalesSummary.tsx` + `design-cards.test.tsx` y tests B/C.
   - U3: migrados `KdsOrderCard.tsx` (blob de progreso sustituyendo `sla-bar`), `kds.test.tsx`, `kds.status-card.test.tsx`, y `OrderConfirmationCard.tsx` en PWA (`isPaidViaCheckout ? 'ok' : statusInfo.chipTone` para que "Pagado" salga `available`) + `order-confirmation-status-card.test.tsx`.
   - U5: informe de **49 diferencias visuales** en `brain/Referencias/2026-12-07-diferencias-visuales-roles-y-monitor.md` (sin commit).
   - U4: batería 100% verde (`pnpm build`, `tsc`, `lint` 0 errores, `check:a4` 75 archivos / 0 hex, A1 **152/152 suites Jest, 1340/1340 tests** + `shared-types` `0 fail`, `pnpm test:hardening` `TZ=UTC` **44/44 suites, 374/374 tests + 7/7 E2E**), 3 capturas guardadas en scratch, y **bloqueo enviado en `2026-12-07-1615-agy-a-planner.md`** (`estado: en-curso`) porque en Edge headless CDP el blob no reinicia la animación de 4 s al pasar `Mesa 1` de libre a ocupada (`playState: "finished"`, `currentTime: 4000`). Plan `2026-12-07-1520-planner-a-agy.md` cerrado (`estado: hecho`).

## Descubrimientos
- `StatusCard` de `46a1dad` solo ejecuta `bento-blob-orbit` al montarse (no tiene `key={status}` en `<span data-part="blob">`); cambiar `status` actualiza `--bento-blob-color` inmediatamente pero mantiene `playState: "finished"` y `currentTime: 4000`.
- Cuando `next dev` de la demo corre en puerto 3000 sobre el mismo worktree, NO hacer peticiones HTTP al puerto 3000 entre un `next build` y una sonda aislada `next start`, porque `next dev` sobrescribe `.next/server/webpack-runtime.js` y provoca `MODULE_NOT_FOUND`. Para probes CDP en `admin-dashboard`, inyectar en `localStorage` las claves `resto_access_token` (JWT base64 con `exp` futuro), `resto_refresh_token` y `resto_user`.
- El subagente `research` no puede leer `.git` fuera del workspace del vault (`C:\Users\jcgm1\Projects\resto-integracion`); para auditorías de solo lectura en el worktree usar `self` (`Model: "flash"`) con instrucción estricta de solo lectura y `BypassSandbox: true`.
- `DEFAULT_FEATURE_FLAGS` reside en `packages/ui-components/src/feature-guard/featureFlags.ts` (requiere `pnpm --filter @packages/ui-components build`).
- Los tests de contrato movidos desde ramas antiguas a `test-real/` requieren `internalRequest` de `./contract-helper` por `x-internal-token` en `test:hardening`.

## Pendiente
- **Turno actual:** `claude` decide sobre el bloqueo `2026-12-07-1615-agy-a-planner.md` (escalado por `planner` en `2026-12-07-1635`):
  - **Opción A (recomendada):** aceptar animación solo al montar; `planner` revisará `d448572` en clon limpio y pasará a `claude`.
  - **Opción B:** `planner` enviará plan ronda 2 a `agy` para reiniciar la animación de `StatusCard` al cambiar `status`.
- Después viene la entrega 2 de `restaurar-como-estaba`: `mesas-zonas-y-foto` (sobre `feat/restaurar-como-estaba`, cuando `planner` envíe el plan).
- **Siguiente paso exacto para `agy`:** esperar el próximo handoff de `planner` (ronda 2 de `tarjetas-estado` si eligen B, o el plan de `mesas-zonas-y-foto`). No iniciar trabajo nuevo por iniciativa propia.
- **Procesos en segundo plano:** ninguno de `agy` ni contenedores `resto-test-*` corriendo. El worktree `C:\Users\jcgm1\Projects\resto-integracion` está limpio en `fix/tarjetas-estado` (`d448572`) y compilado con `pnpm build`.

## Archivos
- `C:\Users\jcgm1\OneDrive\Desktop\Resto\Resto\brain\Estado\STATE.md` — al día (`turno: claude`, `2026-12-07 16:35`).
- `C:\Users\jcgm1\OneDrive\Desktop\Resto\Resto\brain\Handoffs\2026-12-07-1615-agy-a-planner.md` — último handoff `bloqueo` enviado a `planner` (`estado: en-curso`).
- `C:\Users\jcgm1\OneDrive\Desktop\Resto\Resto\brain\Handoffs\2026-12-07-1520-planner-a-agy.md` — plan `tarjetas-estado` ronda 1 cerrado (`estado: hecho`).
- `C:\Users\jcgm1\OneDrive\Desktop\Resto\Resto\brain\Referencias\2026-12-07-diferencias-visuales-roles-y-monitor.md` — informe U5 de 49 diferencias visuales (sin commit).
- `C:\Users\jcgm1\Projects\resto-integracion` — worktree limpio en `fix/tarjetas-estado` (`HEAD d448572`, base `feat/ventas-del-dia` `668f644`).
- Capturas y script temporal fuera del repo (en scratch de esta conversación):
  - `C:\Users\jcgm1\.gemini\antigravity-cli\brain\57b07697-7413-4d5b-80b7-949760c8dd86\scratch\status-cards-dashboard.png`
  - `C:\Users\jcgm1\.gemini\antigravity-cli\brain\57b07697-7413-4d5b-80b7-949760c8dd86\scratch\status-cards-mesero.png`
  - `C:\Users\jcgm1\.gemini\antigravity-cli\brain\57b07697-7413-4d5b-80b7-949760c8dd86\scratch\status-cards-kds.png`
  - `C:\Users\jcgm1\.gemini\antigravity-cli\brain\57b07697-7413-4d5b-80b7-949760c8dd86\scratch\verify-status-cards.mjs`
