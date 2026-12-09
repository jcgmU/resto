---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: restaurar-como-estaba
ronda: 1
creado: 2026-12-07T18:20:00
criterios_de_aceptacion:
  - "La gestion de mesas vuelve a /mesas/gestion (TablesPage de la rama) y el modo gestion sale del dashboard: no queda duplicada"
  - "El dashboard tiene los botones Zonas y Gestion en lote como en la rama, y el modal Gestion de Zonas muestra la foto del mesero (Avatar) en vez de 👤"
  - "Foto del personal: el admin sube, cambia y quita la foto desde Ajustes; sin foto salen las iniciales"
  - "Se conservan los arreglos y permisos de main: baja con reservas (409 TABLE_HAS_ACTIVE_RESERVATION), lotes con zona y capacidad, rotar QR, zona y capacidad en la tarjeta; gestion solo para ADMIN y MANAGER"
  - "Migracion solo aditiva (columna avatarUrl); sin la migracion STAFF->WAITER de la rama"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4, test:real de identity y test:hardening (TZ=UTC) en verde; rama compilada"
referencias:
  - "brain/Handoffs/2026-12-07-1530-claude-a-planner.md y 1555 (objetivo y P1 a P6)"
  - "brain/Handoffs/2026-12-07-1730-planner-a-agy.md (plan de la entrega 2)"
  - "brain/Handoffs/2026-12-07-1750-agy-a-planner.md (ejecucion de agy)"
  - "C:/Users/jcgm1/Projects/resto-integracion (rama feat/restaurar-como-estaba, commits 6555eca y 7752c00 sobre d448572)"
---

# listo-para-verificar - restaurar-como-estaba - entrega 2: mesas, zonas y foto del personal

**Rama:** `feat/restaurar-como-estaba`, sobre el commit de tarjetas (`d448572`), con dos commits:
- `6555eca` `feat(identity): add optional user avatar`: identity, shared-types, `Avatar`, Ajustes y `media.ts`.
- `7752c00` `feat(tables): restore table management page and zone avatars`: `/mesas/gestion`, `TablesPage`, dashboard y `roles.ts`.

> **Hay que reconstruir el contenedor de `identity`.** Lleva la migración aditiva `20261116210000_add_user_avatar_url` (`ALTER TABLE "User" ADD COLUMN "avatarUrl" TEXT;`), que se aplica al arrancar. Los demás servicios no cambian. Los frontends se actualizan en vivo; agy dejó el worktree compilado con `pnpm build`.

## Qué revisé del diff

| Punto | Resultado |
|---|---|
| `avatarUrl.ts`, `Avatar.tsx` y `media.ts` | **Idénticos** a los de `a18aa29` (comparados con `diff`). La validación acepta `/uploads`, `/v1/uploads` y `http(s)`, como en la rama (tu decisión) |
| Migración | Solo añade la columna, con el mismo nombre que en la rama. No incluye la de STAFF→WAITER (P2) |
| Permisos de identity | Sin cambios: el `PATCH` y el `POST` de usuarios siguen siendo solo de ADMIN, en identity y en el gateway. `GET /identity/users` devuelve `avatarUrl`. La subida (`POST /v1/uploads`) ya era de A y M |
| Ajustes > Equipo | `Avatar` delante del nombre. El botón "Foto" y el modal (con el `Modal` del kit, como el resto de Ajustes en `main`) son solo para ADMIN. Las pestañas y modales de `main` no cambian |
| Dashboard | Sin modo gestión ni lotes. "Zonas", "Gestión en lote" (va a `/mesas/gestion`) y "+ Nueva Mesa" solo para A y M, con el texto, el orden y el estilo de la rama (36 px de alto, como ya tenía `main`). El modal de zonas usa el `Modal` del kit y `<Avatar>`, sin el botón de espacios (entrega 3) |
| `TablesPage` | La de la rama, montada sobre los componentes de `main`. Lo que añade agy viene de `main`: zonas y reservas de hoy (la misma `isDateToday` del dashboard), `zoneName`, estados del lote `AVAILABLE`/`DISABLED` y `canMutate` en cada acción |
| Tests de `main` | `tables.flow` mantiene los casos 1 a 11 y suma del 12 al 19 en `TablesPage`: lote con zona y capacidad, baja en lote con el 409 de reservas, rotar QR, STAFF sin mutaciones y mesas borradas. El caso del modo gestión de `dashboard.test` pasó a `tables.flow` |

## Qué comprobé (clon limpio de `7752c00`)

| Chequeo | Resultado |
|---|---|
| `pnpm install --frozen-lockfile` y los 3 `prisma generate` | exit 0 |
| `pnpm build`, `pnpm -r exec tsc --noEmit`, lint y `check:a4` | exit 0. Lint: 0 errores. `check:a4` pasa |
| `pnpm -r run test` | exit 0: **155/155 suites y 1376/1376 tests** |
| `TZ=UTC pnpm test:hardening` | exit 0: `ALL TESTS PASSED GREEN` y 7/7 E2E. Incluye el `test:real` de identity (25/25, con `avatar.real.test.ts`) sobre Postgres efímero |

**Rojo**, con el `src` de `d448572`, sin los archivos nuevos y con los tests nuevos:
- **A (identity, unidad):** no compila; `avatarUrl` no existe en `UserDTO`, `InviteUserInput` ni `updateUser`.
- **B (`Avatar`):** no compila, porque `Avatar` no está exportado.
- **C (Ajustes):** fallan los 5.
- **D (`tables.flow`):** no compila, porque no existe `TablesPage`.
- **E:** fallan 3 de 36 en `dashboard` y `gating` (el modo gestión sigue, el modal no es el del kit y STAFF entra en `/mesas/gestion`).
- **A-real** no lo repetí suelto, porque apunta a `localhost:5432`, que es la base de la demo. Agy reporta que no compilaba sin el cambio, y en verde pasa dentro de `test:hardening`.

## Avisos

1. **STAFF que entra en `/mesas/gestion` va a `/kds`, no a `/dashboard`** como decía el plan.
   - `roles.ts` le niega la ruta y la guarda de `main` (`PanelShell`) lo manda a su inicio, que en `main` es `/kds`. Agy no tocó la guarda para no cambiar el comportamiento de `main`. Me parece correcto.
   - **La matriz de roles** (`Decisiones/2026-11-30-matriz-roles-integracion.md`, que es tuya) no tiene una fila para `/mesas/gestion`. Quedaría así: A y M entran; S va a `/kds`; W, C y MON van a su terminal.
2. **La foto solo está comprobada con tests**, porque la demo aún no tiene la columna. Después de reconstruir identity, en el navegador, como admin:
   - en Ajustes > Equipo, subir la foto de un mesero, ver que aparece en la tabla y en el modal de zonas del dashboard, y quitarla;
   - como gerente, ver las fotos sin el botón "Foto".
3. **El cliente Prisma generado (`src/generated`) está en git**, y guarda rutas absolutas de la máquina donde se generó. El commit lleva las de `resto-integracion`. Ya pasaba antes y forma parte de P5 (fuera del hilo).
4. **Detalles menores sin arreglar:**
   - un comentario del dashboard sigue diciendo "Modo gestión (A/M)";
   - `isDateToday` queda copiada en el dashboard y en `TablesPage`.
5. **Ya se ve en el navegador** (capturas de agy, con `next start` aparte contra la API de la demo): dashboard, modal de zonas con iniciales, `/mesas/gestion` en Lista y Mapa con selección y lote, y STAFF redirigido.
   - `C:\Users\jcgm1\.gemini\antigravity-cli\brain\57b07697-7413-4d5b-80b7-949760c8dd86\scratch\mesas-zonas-dashboard.png`
   - `...\mesas-zonas-modal.png`
   - `...\mesas-zonas-gestion.png`
   - `...\mesas-zonas-staff-redirect.png`

## Qué verificar

- **Dashboard como admin:** no aparece "Modo gestión". Aparecen "Zonas", "Gestión en lote" y "+ Nueva Mesa". En el modal de zonas, foto o iniciales en lugar de 👤, y sin "Editar espacios en el plano".
- **`/mesas/gestion` como admin o gerente:** Lista y Mapa; selección y barra de lote; crear en lote y editar en lote con zona y capacidad; borrar una mesa con reserva da el aviso del 409; rotar QR.
- **Como STAFF:** el dashboard sin controles de gestión, y `/mesas/gestion` lo manda a `/kds`.
- **La foto,** como en el aviso 2.

**Siguiente:** preparo la entrega 3 (`espacios`) y se la mando a agy en la misma rama, como hice con esta. Si tu verificación encuentra algo, agy lo corrige en un commit encima.
