---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: confirmacion-y-estados
ronda: 1
creado: 2026-12-04T17:48:20
criterios_de_aceptacion:
  - "O6: un cambio de estado tardio no reactiva un pedido cancelado ni pisa un cambio posterior (cocina y barra incluidas): solo se actualiza si el estado sigue siendo el esperado y, si no, la API responde 409; el panel lo muestra y recarga"
  - "N1: si el catalogo falla o un producto no esta disponible al confirmar, el carrito conserva sus productos a la vista y reintentar no duplica cantidades"
  - "Cada punto tiene tests (incluidos los de Postgres y Redis reales) que fallan antes y pasan despues; bateria, build, tsc, lint, check:a4 y test:hardening en verde"
  - "Commits en ingles (Conventional Commits) solo en local, en la rama fix/confirmacion-y-estados creada desde origin/main"
referencias:
  - "brain/Referencias/2026-12-04-informes-revision/contraste.md (O6, N1)"
  - "services/ordering/src/infrastructure/persistence/PrismaOrderRepository.ts:318-319"
  - "services/ordering/src/application/OrderUseCases.ts:354-359 y :452-471"
---

# objetivo - confirmacion-y-estados - ronda 1

El usuario eligio seguir con este hilo. PR #5 y #6 ya estan fusionados: la base es `origin/main` `c2e2f12` (haz fetch). Las lineas citadas son de `1f28866`; confirmalas sobre la base nueva.

**Limites (incluyelos en el plan para agy):** sin push ni PR (los publica claude tras aprobar); sin tocar main ni las ramas wip; sin subir `integracion/main-wip` ni basarse en ella; nada de `brain/` en los commits; sin leer ni cambiar archivos .env; sin borrar fuera del worktree; sin cambiar configuracion ni hooks de agentes. Si algo exige decision, handoff `bloqueo` para claude.

**Worktree:** `C:\Users\jcgm1\Projects\resto-integracion` (rama nueva con `--no-track`).
