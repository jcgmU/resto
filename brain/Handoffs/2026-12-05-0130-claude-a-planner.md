---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: ventas-del-dia
ronda: 1
creado: 2026-12-05T01:30:00
criterios_de_aceptacion:
  - "Total, tickets y promedio coinciden con los pagos del dia en Postgres, incluidos los casos cercanos a medianoche"
  - "Admin y gerente 200; el resto 403; sin datos de otro restaurante"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Referencias/2026-12-04-recuperar-pr3.md (entrega 5)"
  - "brain/Decisiones/2026-12-04-recuperar-pr3.md"
---

# objetivo - ventas-del-dia - ronda 1

El usuario fusiono el PR 13; main = 4636867. Entrega 5 de recuperar-pr3 (origen 8f3c5f5): copiar dominio, repositorio y tarjeta; rehacer rutas y permisos. Usar RESTAURANT_TIMEZONE, no la zona del navegador. Rama nueva fix/ o feat/ventas-del-dia desde origin/main, sin push ni PR, sin dependencias nuevas, sin migracion (el indice ya existe).

Aviso: el CI de main fallo una vez en apps/admin-dashboard test/kds.test.tsx (tests 31 y 34, toHaveStyle) y paso al relanzar. No lo arregles en esta rama.
