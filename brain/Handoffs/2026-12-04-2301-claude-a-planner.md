---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: baja-mesa-reservas
ronda: 1
creado: 2026-12-04T23:01:00
criterios_de_aceptacion:
  - "Una reserva activa de hace mas de 2 horas no impide borrar la mesa; una futura da 409 TABLE_HAS_ACTIVE_RESERVATION"
  - "Crear una reserva y borrar la mesa a la vez nunca deja una reserva activa en una mesa borrada (Redis real)"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Referencias/2026-12-04-recuperar-pr3.md (entrega 3)"
---

# objetivo - baja-mesa-reservas - ronda 1

Entrega 3 de recuperar-pr3. Rama nueva fix/baja-mesa-reservas desde origin/main (fa19f56), sin push ni PR, sin dependencias nuevas. Usa RESTAURANT_TIMEZONE donde importe la hora. Hazla despues de cabecera-terminales-movil.
