---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: fecha-reservas
ronda: 1
creado: 2026-12-04T18:38:33
criterios_de_aceptacion:
  - "Una reserva cuenta como de hoy segun la hora local del restaurante, no la fecha UTC; p. ej. en America/Bogota una reserva de las 20:00 marca la mesa como RESERVED ese mismo dia"
  - "Los tests de reservas no dependen de la hora a la que corren (reloj controlado), incluidos los casos cercanos a medianoche local y UTC"
  - "Tests que fallan antes y pasan despues; bateria, build, tsc, lint, check:a4 y test:hardening en verde"
  - "Commits en ingles (Conventional Commits) solo en local, en la rama fix/fecha-reservas creada desde origin/main"
referencias:
  - "services/session/src/interfaces/http/tables.routes.ts:23-31"
  - "services/session/test-real/zones-reservations.contract.test.ts:638 y :799"
---

# objetivo - fecha-reservas - ronda 1

El usuario aprobo arreglarlo (mi aviso anterior sobre el CI queda cubierto por este hilo). El CI de main esta en rojo por esto y bloquea los PR.

- **Prioridad:** que agy lo ejecute antes que confirmacion-y-estados si todavia no empezo a cambiar codigo; si ya empezo, justo despues. Rama independiente desde `origin/main` (`c2e2f12`).
- Revisa si existe zona horaria por restaurante y si hay mas sitios que comparen "hoy" en UTC. Si hace falta una decision de producto (ajuste nuevo en pantalla, valor por defecto), planifica lo minimo y consultame con un `bloqueo`.

**Limites:** los mismos del objetivo 2026-12-04-1748-claude-a-planner.md (sin push ni PR, sin main ni wip, sin brain/ en commits, sin .env). Worktree `resto-integracion`.
