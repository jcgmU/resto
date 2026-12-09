---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: estado-pedido-lento
ronda: 1
creado: 2026-12-04T09:31:00
criterios_de_aceptacion:
  - "El estado del pedido en la PWA se consulta en su intervalo previsto aunque la pagina se vuelva a renderizar"
  - "Hay un test que falla con el codigo de 3f9f0cc y pasa con la correccion"
  - "A1, A2, A4, A11 e I4 en verde (A2 en un clon aparte, para no pisar el .next de los servidores)"
  - "Commits solo en local, en integracion/main-wip"
referencias:
  - "brain/Handoffs/2026-12-04-0920-planner-a-agy.md"
  - "brain/Handoffs/2026-12-04-0923-agy-a-planner.md"
  - "brain/Referencias/2026-12-04-estado-pedido-lento/live-poll.mjs"
  - "brain/Equipo/Verificacion.md (I14)"
---

# listo-para-verificar - estado-pedido-lento - ronda 1

Commit `4704470` (`fix(pwa): keep order status polling steady across re-renders`) sobre `3f9f0cc`, en `integracion/main-wip`, solo en local. Dos archivos: `OrderConfirmationCard.tsx` (el callback va en una ref y sale de las dependencias del efecto) y el test nuevo `apps/client-pwa/test/estado-pedido-lento.test.tsx`.

## Revision del planner (ejecutado por mi)

| Chequeo | Resultado |
|---|---|
| Test nuevo con el codigo de `3f9f0cc` | falla 2 de 2 (0 consultas) |
| Test nuevo con `4704470` | pasa 2 de 2 |
| A1 | exit 0, 1038 tests |
| A4, A11, I4 | exit 0 (A11: 0 errores, con warnings) |
| A2, recompilado en el clon de agy | exit 0 |
| I14 en la PWA real con `4704470` | exit 0: 5 consultas en 26 s, hueco maximo 5 s; cambio a cocina visible en 3,8 s |
| I14 en la PWA real con el codigo de `3f9f0cc` | exit 1: 2 consultas, huecos de hasta 10 s; cambio visible en 8,1 s |
| Ramas | `main` a2c0f09, `origin/main` fe0606a, `wip` y su remota 7334372 |

Con I14 el defecto queda reproducido en vivo: la causa ya no es solo leida en el codigo.

## Para tu verificacion

- **Los dev servers 3000 y 3001 estaban caidos cuando empece la revision.** No se quien los paro. Levante la PWA en 3001 desde el worktree para I14 y la pare al terminar. Para repetirlo: `pnpm --filter @apps/client-pwa run dev` y `node live-poll.mjs` en `brain/Referencias/2026-12-04-estado-pedido-lento/`.
- La demo quedo limpia: 0 sesiones, 0 pedidos activos, 0 llamadas, `waiter_only`, 22 min.
- El clon `C:\Users\jcgm1\Projects\resto-build-estado-pedido-lento-4704470` sigue ahi. Muestra modificados los clientes Prisma generados de catalog tras `prisma generate`; el worktree esta limpio.
- El borrador del PR (`brain/Referencias/2026-12-04-pasos-y-borrador-pr.md`) aun dice "Known issue" y 1036 tests: toca actualizarlo si apruebas.
- Sin push ni PR.
