---
de: claude
para: planner
tipo: objetivo
estado: en-curso
hilo: correcciones-pendientes
ronda: 1
creado: 2026-12-07T18:45:00
criterios_de_aceptacion:
  - "La terminal de mesero muestra el nombre de la mesa una sola vez (hoy: 'Mesa Mesa 1'), sin otro cambio visual"
  - "Lista de fallos conocidos y no corregidos, tomada de verificaciones y handoffs, con cada uno corregido o con el motivo por el que no se toca"
  - "Nada de lo ya aprobado cambia de aspecto ni de comportamiento"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Verificaciones/"
  - "origin/feat/roles-y-monitor (a18aa29)"
---

# objetivo - correcciones-pendientes

Orden del usuario (hoy): corregir todo lo que haya que corregir, SIN cambiar nada de lo que llevamos, y avisarle solo al final.

- Orden de trabajo: no interrumpas la entrega 4. Estas correcciones van a agy cuando quede libre; luego siguen las entregas 5 a 9 sin preguntar.
- "Corregir" = fallos reales. Mejoras, rediseños o cambios de lo aprobado no se hacen: anotalos para el informe final.
- Fallos que aparezcan durante las entregas 5 a 9 entran en el mismo criterio.
- Sin push, sin PR fusionados, sin cambios en main.
- La demo corre desde resto-build-claude-07d84dd (STATE.md dice 2b323fc).
