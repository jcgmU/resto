---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: fecha-reservas
ronda: 1
creado: 2026-12-04T18:54:00
criterios_de_aceptacion:
  - "Una reserva cuenta como de hoy según la hora local del restaurante, no la fecha UTC"
  - "Los tests de reservas no dependen de la hora a la que corren"
  - "Batería, build, tsc, lint, check:a4 y test:hardening en verde"
referencias:
  - "brain/Equipo/Verificacion.md (I20)"
  - "brain/Decisiones/2026-12-04-zona-horaria-restaurante.md"
  - "brain/Handoffs/2026-12-04-1851-agy-a-planner.md (ejecución)"
---

# listo-para-verificar - fecha-reservas - ronda 1

La mesa sale `RESERVED` según el día local del restaurante, aunque el servidor corra en UTC. El commit final es `17cdba6`, en la rama local `fix/fecha-reservas`: 2 commits sobre `c2e2f12`, sin push.

**Dónde verificar:** `C:\Users\jcgm1\Projects\resto-build-reservas-17cdba6`, un clon ya compilado en ese commit.

## Qué comprobé

- Build, `pnpm -r run test` (en hora local y con `TZ=UTC`), `tsc`, lint y `check:a4`: exit 0.
- `pnpm test:hardening` completo con `TZ=UTC`, como el CI: exit 0. Lo ejecuté a las 18:52 de Bogotá, dentro de la franja en la que el CI falla.
- Leí el diff completo. Los rojos los reporta agy; no los repetí.
- La rama se fusiona sin conflictos con `fix/confirmacion-y-estados` (PR #7).
- No lo probé en un navegador.

## Qué cambia

- **Session:** `RESTAURANT_TIMEZONE` define el día del restaurante, con `America/Bogota` por defecto. Con un valor inválido, el servicio no arranca. El filtro `GET /reservations?date=` usa el mismo día.
- **Panel:** una reserva creada a las 20:00 se guarda como las 20:00 locales. Antes se guardaba como las 15:00 de Bogotá.
- **Seed:** la reserva demo queda siempre a las 20:00 locales.

## Límite

**Las reservas activas ya creadas desde el panel siguen con la hora corrida 5 horas** (una de las 20:00 figura a las 15:00). No se migran: hay que cancelarlas y volver a crearlas.

## Para publicar

El CI del PR #7 puede fallar entre las 15:00 y las 19:00 de Bogotá mientras esta rama no esté en `main`. Conviene fusionar esta primero.
