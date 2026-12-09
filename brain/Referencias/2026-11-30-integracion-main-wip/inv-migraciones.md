# Investigación: migraciones Prisma, cliente generado y arranque (merge origin/main → wip)

Fuente: worktree `C:/Users/jcgm1/Projects/resto-inv` (merge `--no-commit --no-ff origin/main` en curso sobre 7334372). Base común a2c0f09, main fe0606a, wip 7334372. Solo lectura: no se tocó el merge, Docker ni BDs (Docker Desktop además estaba apagado: `docker volume ls` falló al conectar con el daemon).

---

## 1. schema.prisma: base / main / wip

### identity
- **base → main:** el único cambio es `enum UserStatus { … DISABLED }`. Nada más: ni campos de User, ni RefreshToken, ni índices. El hardening de main (revokeAllForUser, findWithPasswordById, tenant.delete) solo toca código de repositorios y usa columnas que ya existían (`revokedAt`, `passwordHash`).
- **base → wip:** `enum Role` + WAITER, MONITOR, CASHIER; `Tenant` + operatingMode, estimatedPrepMinutes, invoiceMode; `User` + monitorKind.
- **Merge automático (worktree):** `services/identity/prisma/schema.prisma` quedó como `M` (sin conflicto) y contiene la unión correcta: wip + DISABLED. Diff contra 7334372 = solo la línea `DISABLED`. **Validado.**
- Nota: el enum de roles se llama `Role` (no `UserRole`).

### catalog y ordering
- **base → main:** sin cambios de esquema (diff vacío).
- **base → wip:** cambios de catalog (prepTimeMinutes, destination, índices sortOrder) y de ordering (SLA/notes, OrderStatusEvent, kitchen/barStatus, destination, factura, cancelReason), todos con su migración.
- Al merge solo aporta wip, así que no hay conflicto de esquema.

### ¿Hay cambios de esquema en main sin migración?
**No.** El único cambio de esquema de main (DISABLED) tiene su migración `20261026200000_add_disabled_user_status`.

### ¿Difieren los init_* entre ramas?
**No.** `git diff origin/main 7334372` sobre `20261006190000_init_identity`, `20261006190000_init_catalog` y `20261006185824_init_ordering` da vacío. Los checksums coinciden y no habrá avisos de "modified after applied".

### migration_lock.toml
- identity: base y main no lo tienen; wip lo añadió (`provider = "postgresql"`). El merge lo conserva (lo aporta solo una rama). Es correcto.
- ordering: existe en todas las ramas. catalog: no existe en ninguna. Es cosmético: Prisma lo crea en el siguiente `migrate dev`, y `migrate deploy` no lo necesita.

---

## 2. Línea de migraciones reconciliada

Prisma ordena por nombre de carpeta (timestamp lexicográfico).

**identity** (5):
1. 20261006190000_init_identity
2. 20261014225751_tenant_settings (wip)
3. 20261021203000_add_waiter_monitor_roles (wip): `ALTER TYPE "Role" ADD VALUE 'WAITER'; … 'MONITOR'`
4. 20261021204500_add_cashier_monitor_kind_invoice_mode (wip): `ADD VALUE IF NOT EXISTS 'CASHIER'` + columnas con `IF NOT EXISTS`
5. 20261026200000_add_disabled_user_status (main): `ALTER TYPE "UserStatus" ADD VALUE 'DISABLED'`

Corrección a la premisa: dentro de identity, la de main (20261026) es la **última**, no queda intercalada. La 20261109 pertenece a ordering. Por eso en identity solo hay "fuera de orden" para la BD de main (ver 3b), no para la de wip.

**catalog** (4, todas de wip): init → 20261014160000_add_check_constraints → 20261014180000_add_prep_time_and_sort_indices → 20261021213000_add_category_destination.

**ordering** (5, todas de wip): init → 20261014160000_add_check_constraints → 20261014180000_add_order_sla_notes_history → 20261021213000_add_destination_and_invoice_fields → 20261109150000_order_cancel_reason.

En el worktree ya están todas presentes: la de main entró como `A` y las de wip ya existían.

### `migrate deploy` sobre BD vacía
Funciona en este orden:
- Postgres es `postgres:16-alpine` (docker-compose e infra/test). Desde PG 12, `ALTER TYPE … ADD VALUE` puede ejecutarse dentro de una transacción. Prisma envía cada migration.sql como un script multi-sentencia (transacción implícita). La única restricción es que el valor nuevo no puede **usarse** en la misma transacción.
- Ninguna migración usa el valor que añade: WAITER/MONITOR solo se añaden; la de CASHIER añade el valor y columnas TEXT sin relación; DISABLED se añade sola. Ningún `DEFAULT` ni `UPDATE` usa el valor nuevo. No hay problema.
- Los enums `Role` y `UserStatus` son independientes, así que el orden entre ellos no importa.
- main ya ejecuta este mismo flujo sobre BDs vacías en `scripts/test-hardening.mjs` (`migrate deploy` de los 3 servicios sobre una BD recién creada). Tras el merge aplicará las 5+4+5.

---

## 3. BDs existentes

Versión de Prisma: `prisma` y `@prisma/client` `^5.22.0` en los 3 servicios y en ambas ramas; el lockfile resuelve 5.22.0 en ambas.

Cómo se comporta Prisma 5 con migraciones fuera de orden (comportamiento del schema-engine; no se pudo probar porque Docker estaba apagado y la tarea era de solo lectura):
- `migrate deploy` aplica todas las migraciones del directorio cuyo nombre no esté en `_prisma_migrations` y que no tengan registro fallido, en orden de nombre, sin importar que haya otras más nuevas ya aplicadas. No hace diagnóstico de historia divergente y no da error. Solo falla con P3009 si hay migraciones fallidas.
- `migrate dev` sí diagnostica la historia comparando posición a posición. Con una migración no aplicada más antigua que una aplicada, detecta "histories diverge" y propone **reset** (pérdida de datos). **No usar `migrate dev` contra la BD de main.**
- `migrate status` listará las pendientes. Esa es la verificación previa recomendada.

### (a) BD de wip (volumen del proyecto compose `resto`, carpeta OneDrive\…\Resto)
- identity: tiene init, tenant_settings, waiter_monitor y cashier. Falta `20261026200000_add_disabled_user_status`, que es **posterior** a todas las aplicadas, así que es un caso normal y no está fuera de orden. `migrate deploy` (que el contenedor ya ejecuta al arrancar) la aplica. `ADD VALUE 'DISABLED'` sin `IF NOT EXISTS` funciona porque el valor no existe.
- catalog y ordering: no hay nada nuevo. `migrate deploy` = no-op.
- **No hace falta `migrate resolve` ni SQL manual.**

### (b) BD de main (volumen `resto-main-test_postgres_data`, proyecto compose `resto-main-test`, worktree `C:\Users\jcgm1\Projects\resto-main-test`, HEAD fe0606a)
Solo como dato: según los handoffs del 2026-11-09, el stack está parado con los volúmenes intactos y los contenedores renombrados a `resto-main-test_*`. No se inspeccionó (Docker estaba apagado).
- identity: tiene init y DISABLED. Le faltan tenant_settings, waiter_monitor y cashier, que son **anteriores** a DISABLED (fuera de orden). `migrate deploy` las aplica igualmente. No chocan entre sí: columnas nuevas, `ADD VALUE` sobre `Role` y la de CASHIER/monitorKind/invoiceMode ya con `IF NOT EXISTS`. No hace falta `migrate resolve`.
- catalog: init → aplica las 3 de wip.
- ordering: init → aplica las 4 de wip.
- **Riesgo con datos:** los `ADD CONSTRAINT … CHECK` validan las filas existentes: `price >= 0`, `quantity > 0 AND <= 99`, `total >= 0` y `amount >= 0`. main valida esos mismos rangos en el código (`MAX_ITEM_QUANTITY = 99` y `price < 0` → error), así que en principio no hay filas inválidas. Si alguna existiera, la migración queda marcada como fallida (P3018/P3009) y habría que corregir los datos y ejecutar `prisma migrate resolve --rolled-back <nombre>`.
- Recomendación: antes de arrancar el código fusionado contra ese volumen, ejecutar `prisma migrate status` en los 3 servicios.

### ¿`ADD VALUE IF NOT EXISTS` en la migración de DISABLED?
- **No editarla.** Ya está aplicada en la BD de main con su checksum. Cambiarla provoca el aviso de "migration modified after applied" y hace que `migrate dev` pida reset.
- Solo sería necesaria si alguna BD tuviera DISABLED sin registro en `_prisma_migrations` (por ejemplo, tras un `db push`). No hay indicios de eso: brain/ no menciona `db push`, `migrate resolve` ni `_prisma_migrations`.
- Si apareciera ese caso, se resuelve con `prisma migrate resolve --applied 20261026200000_add_disabled_user_status`, no editando el SQL.

### Ojo con el nombre del proyecto compose
Los volúmenes dependen del nombre del proyecto (el nombre de la carpeta por defecto):
- desde `OneDrive\…\Resto` → `resto_*` (BD de wip);
- desde `C:\Users\jcgm1\Projects\resto-inv` → `resto-inv_*` (BD nueva y vacía);
- `resto-main-test` → BD de main.

Además, los `container_name` son fijos (`resto_identity`, …), así que dos stacks no pueden convivir.

---

## 4. Cliente Prisma generado versionado (`services/identity/src/generated/client/*`)

- **Por qué está en git:** identity y catalog generan con `output = "../src/generated/client"` y el código importa `../../generated/client`; ordering genera en node_modules (`@prisma/client`) y no está versionado. Se versionó desde el commit inicial 16e1fcd y ninguna rama tiene `postinstall`/`prisma generate` en los scripts de package.json. Los tests y `ts-node`/`tsc` locales dependen de que exista en el árbol.
- También está versionado `query_engine-windows.dll.node` (unos 19 MB) en identity y catalog, a pesar de que `.gitignore` excluye `**/generated/client/*.node`: se añadió antes de la regla. Es idéntico en ambas ramas.
- **.gitignore:** ninguna de las dos ramas (main ni wip) ignora `generated/client` completo; solo los `*.node`.
- Existe la rama `origin/feat/roles-y-monitor` con el commit 5b6daa8, "chore(prisma): stop versioning generated clients and generate them on install and build", que hace justo eso: ignora `services/*/src/generated`, añade postinstall/build/test/dev con `prisma generate` y `scripts/copy-generated-client.mjs`. No está ni en main ni en wip. Es una decisión aparte, fuera de este merge.
- **Docker no depende del versionado:** el stage `build` de los 3 Dockerfiles ejecuta `prisma generate` y sobrescribe el cliente. Los Dockerfiles son idénticos en base, main y wip.
- **Estado del conflicto:**
  - `UU` en edge.js, index.js y package.json (el inlineSchema y el hash del nombre del paquete difieren);
  - `M` auto-fusionados en index.d.ts, index-browser.js, wasm.js, runtime/*.d.ts y `generated/client/schema.prisma`. La copia de schema auto-fusionada coincide con el schema unificado, salvo los finales de línea CRLF.
  - Un merge textual de código generado no es fiable.
- **Resolución recomendada:**
  1. Tomar cualquiera de los dos lados de los 3 `UU`: `git checkout --ours -- services/identity/src/generated/client` (o `--theirs`).
  2. Con `prisma/schema.prisma` ya unificado: `pnpm --filter @services/identity exec prisma generate`.
  3. Comprobar que `inlineSchema` y `index.d.ts` incluyen DISABLED y WAITER/MONITOR/CASHIER/monitorKind.
  4. `git add services/identity/src/generated/client`.
- catalog: su cliente generado solo cambió en wip y el schema de catalog solo cambió en wip, así que queda coherente sin conflicto. Opcionalmente, regenerar para confirmar que no hay diff.

---

## 5. Seed, docker-compose y aplicación de migraciones al arrancar

### Cómo se aplican las migraciones (igual en ambas ramas)
- La imagen prod de identity, catalog y ordering usa `CMD ["sh","-c","./node_modules/.bin/prisma migrate deploy && node dist/index.js"]`. El stage `build` ejecuta `prisma generate`.
- El target `dev` ejecuta `pnpm dev` sin migrate ni generate, pero `docker-compose.dev.yml` solo sobrescribe el gateway.
- `scripts/start-demo.mjs` (wip) levanta `docker compose --profile services up -d [--build]` y después ejecuta el seed. No llama a prisma directamente: las migraciones las aplica el CMD de cada contenedor.
- `scripts/test-hardening.mjs` (main) crea BDs efímeras y ejecuta `migrate deploy` + `generate` de los 3 servicios.
- **Conflicto en la raíz de `package.json`:** wip añade check:a4, seed:demo, demo y test:e2e; main añade test:hardening y `packageManager: pnpm@9.15.9`. Resolución: unión de los scripts (y conservar packageManager, que ya está fuera del bloque en conflicto).

### Seed (`scripts/seed-demo.mjs`, solo existe en wip)
- Va 100% por HTTP a través del gateway (`GATEWAY_URL`, por defecto :4000). No toca Prisma ni SQL, así que no depende de las migraciones salvo de que existan las columnas y enums de wip.
- Dependencias que la resolución del merge debe mantener:
  - `POST /v1/identity/users` con `role: WAITER | MONITOR | CASHIER` y `monitorKind`. En main, `InviteUser.ts` **solo admite MANAGER | STAFF** (`'Role must be MANAGER or STAFF'`). InviteUser.ts está en conflicto: si se resuelve con la versión de main, el seed falla con 400.
  - Rutas solo de wip: `/v1/zones`, `/v1/tables`, `/v1/reservations`. `routeTable.ts` del gateway está en conflicto y debe conservarlas.
  - `GET /v1/identity/users` está en ambas ramas.

### docker-compose.yml
Un único hunk en conflicto, en los puertos de catalog:
- main: `expose: ["4002"]`, es decir, catalog no se publica al host (hardening).
- wip: `ports: ["127.0.0.1:4002:4002"]`.

El seed no necesita :4002 (va por el gateway), así que adoptar `expose` de main es compatible con el seed. Hay que confirmar que nada de wip (e2e-demo, scripts locales, admin con uploads) llame a :4002 desde el host; no se ve en el seed.

Todo lo demás de wip se auto-fusionó sin conflicto: bind a 127.0.0.1, INTERNAL_SHARED_SECRET, MIN_ADMIN_PASSWORD_LENGTH, SESSION_TTL_SECONDS, URLs internas, volumen `catalog_uploads` y healthcheck `/health/live`.

---

## Decisiones para el usuario
1. Puerto de catalog: `expose` (main, más seguro) o `127.0.0.1:4002` (wip). Recomendado: `expose`, salvo que se use :4002 desde el host.
2. Cliente generado: regenerar y seguir versionándolo en este merge (mínimo), o incorporar después la estrategia de 5b6daa8 (`feat/roles-y-monitor`) para dejar de versionarlo.
3. Qué BD se reutiliza tras el merge: la de wip no necesita nada; la de main necesita `migrate status`, después deploy y vigilar los CHECK. **Nunca usar `migrate dev` ni `down -v`** sobre `resto-main-test`.
4. InviteUser.ts: la resolución debe admitir los roles de wip además de la lógica DISABLED/ManageTeam de main.
