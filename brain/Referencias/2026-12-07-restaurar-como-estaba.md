# Restaurar la app como estaba en `origin/feat/roles-y-monitor`

- **Fecha:** 2026-12-07
- **Hilo:** `restaurar-como-estaba` (objetivo `Handoffs/2026-12-07-1530-claude-a-planner.md`). Sustituye el orden de `Referencias/2026-12-04-recuperar-pr3.md`; D4 y D5 dejan de aplazarse.
- **Comparado:** `origin/feat/roles-y-monitor` (`a18aa29`) con `feat/ventas-del-dia` (`668f644`, que es `main` más el PR 14).

## De dónde sale lo que falta

En la rama hay 32 commits propios. Lo que sigue fuera y se ve en pantalla sale de estos:

| Commit | Qué trae | Ya en `main`/PR 14 |
|---|---|---|
| `46a1dad` | Migración de admin, terminales y PWA al sistema de diseño: `StatusCard`, `Avatar`, `Button` en todas las pantallas, modales de mesas y contraseña sobre `Modal`, menú, meseros, `CategoryCard`, `ProductCard`, `AvailabilityToggle`, caja, PWA (`ProductDetailSheet`, `CartSheet`, `CartFab`, `CartSummaryBar`, `QuantityStepper`, menú) y la foto de perfil (columna `avatarUrl` en identity) | `Modal`, `BottomSheet` y `Button` ya existen (PR 10). Falta el resto |
| `6cbeead` (+ parte de `c814c04`) | Editor de espacios: polígonos de zona validados en session, `floorplan/` en shared-types, página `/mesas/espacios` con flag `space-editor: true` | No |
| `f9b0d60`, `bf43f75` | Ruta del plato (`OrderRoute`) en cocina, bar y caja; caja lee el historial | No |
| `02c2745` | Moneda y formato por restaurante: columnas `currency` y `locale` en identity, `formatMoney`, proveedores en admin y PWA, ajuste en `/ajustes` | No |
| `36edc38` | Manifest de la PWA con `id`, `scope` e iconos de 512 y maskable | No |
| `f311ba1` | Modales con foco atrapado y fondo inerte (`useModalLock`) | Sí (PR 10) |
| `d7c6547`, `7313f70`, `d7cf54d`, `8f3c5f5` | Monitor con nombre de mesa, contraseña en terminales, baja de mesas, caja, ventas | Sí (PR 9 a 14) |

## Entregas

Todas van en **una sola rama acumulada** sobre la de tarjetas, en el worktree de la demo (`C:\Users\jcgm1\Projects\resto-integracion`). Cada entrega:
- es uno o varios commits;
- queda compilada y funcionando en la demo;
- tiene test en rojo antes, y batería, build, tsc, lint, `check:a4` y `test:hardening` (`TZ=UTC`) en verde;
- trae una lista pantalla por pantalla: cómo estaba, cómo queda y comprobación en navegador.

Las migraciones solo añaden columnas.

**Regla común:** se copia la versión de la rama. Se conserva de `main` lo que arreglaron los PR 4 a 14, la seguridad (token interno, JWT obligatorio) y la matriz de permisos. Lo que no encaje va a claude como `bloqueo`.

| Orden | Entrega | Commits de origen | Se ve en | Migración |
|---|---|---|---|---|
| 1 | `tarjetas-estado` (en curso) | `46a1dad` (parte) | Panel, mesas, terminal de mesero, cocina, ventas, confirmación en la PWA | no |
| 2 | `mesas-zonas-y-foto` | `46a1dad` (parte), `99e53d5`/`c814c04` (`TablesPage`) | `/mesas/gestion` vuelve (P1) y el modo gestión sale del dashboard; botones Zonas y Gestionar mesas; modal Gestión de Zonas con la foto del mesero; foto en Ajustes | identity: `avatarUrl`, opcional |
| 3 | `espacios` | `6cbeead`, `c814c04` (parte) | `/mesas/espacios` y su botón en el modal de zonas | no (Redis) |
| 4 | `ruta-del-plato` | `f9b0d60`, `bf43f75` | Cocina, bar y caja | no |
| 5 | `sistema-de-diseno-panel` | `46a1dad` (resto, admin) | Modales de mesas y contraseña, menú, meseros, categorías, productos, caja, cabeceras, login y registro | no |
| 6 | `sistema-de-diseno-pwa` | `46a1dad` (resto, PWA) | Menú, detalle de producto, carrito y botón del carrito | no |
| 7 | `moneda-por-restaurante` | `02c2745` | Todos los precios; ajuste en `/ajustes` | identity: `currency` y `locale`, con valor por defecto |
| 8 | `manifest-pwa` | `36edc38` | Instalación de la PWA | no |
| 9 | `diferencias-restantes` | Lo que quede del informe de tarjetas (`Referencias/2026-12-07-diferencias-visuales-roles-y-monitor.md`) | Según el informe | no |

La 2 va primero por orden de claude (P1). Los servicios de la demo corren en Docker (`resto-int`): agy no los toca; cada entrega con backend lista los servicios a reconstruir y claude los reconstruye (la migración se aplica sola al arrancar). La 5 y la 6 se pueden partir más si salen grandes.

## Decisiones de claude (2026-12-07, handoff 1555)

- **P1:** como la rama. Vuelve `/mesas/gestion`; el modo gestión sale del dashboard (sin duplicar). Se conservan los arreglos de mesas posteriores.
- **P2:** no se trae la migración STAFF a WAITER.
- **P3:** no se traen `KdsRail` ni `/dev/componentes`.
- **P4:** se mantiene la demora visible al comensal.
- **P5:** Prisma fuera de git queda fuera del hilo.
- **P6:** una sola rama, `feat/restaurar-como-estaba`, sobre el commit de tarjetas.
