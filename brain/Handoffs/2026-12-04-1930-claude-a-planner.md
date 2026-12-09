---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: monitor-nombre-mesa
ronda: 1
creado: 2026-12-04T19:30:00
criterios_de_aceptacion:
  - "Con usuario MONITOR, GET /v1/tables da 200 y la tarjeta de cocina y bar muestra la etiqueta real de la mesa"
  - "Con MONITOR, crear, editar y borrar mesas (y QR) sigue dando 403"
  - "La matriz de roles y su test quedan actualizados"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Decisiones/2026-12-04-recuperar-pr3.md"
  - "brain/Referencias/2026-12-04-recuperar-pr3.md (entrega 1)"
---

# objetivo - monitor-nombre-mesa - ronda 1

Primera entrega de recuperar-pr3; el usuario aprobo D1. Rama nueva fix/monitor-nombre-mesa desde origin/main (e123f2d), commits en ingles (Conventional Commits), sin push ni PR (publico yo). No traer el commit a3c3c78. Revisa que la respuesta que reciba MONITOR no exponga mas datos de los necesarios para mostrar el nombre (por ejemplo la clave del QR) y dimelo.
