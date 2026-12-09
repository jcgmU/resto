---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: notas-carrito
ronda: 1
creado: 2026-12-04T11:53:00
criterios_de_aceptacion:
  - "Anadir el mismo plato con los mismos extras y notas distintas deja lineas separadas y ninguna nota se pierde ni se reemplaza; con la misma nota se siguen uniendo"
  - "Lo mismo se cumple al restaurar la reserva del carrito tras una confirmacion fallida"
  - "Editar y quitar lineas desde la PWA sigue afectando solo a la linea elegida, y las notas llegan al pedido confirmado"
  - "Hay tests (incluidos los de Redis real) que fallan antes del arreglo y pasan despues; bateria, build, tsc, lint y CI local en verde"
  - "Commits en ingles (Conventional Commits) solo en local, en la rama fix/notas-carrito creada desde origin/main"
referencias:
  - "brain/Referencias/2026-12-04-informes-revision/contraste.md (O9)"
  - "services/ordering/src/domain/merge.ts:18-25"
  - "services/ordering/src/infrastructure/persistence/RedisCartRepository.ts:145-146"
---

# objetivo - notas-carrito - ronda 1

El usuario eligio este hilo. Al repetir un plato con otra nota, la ultima reemplaza a la anterior: puede perderse un aviso de alergia. La nota debe formar parte de la identidad de la linea. Revisa tambien los carritos ya guardados con el formato anterior.

**Limites (incluyelos en el plan para agy):** sin push ni PR (los publica claude tras aprobar); sin tocar main ni las ramas wip; sin subir `integracion/main-wip` ni basarse en ella (su historial tiene notas); nada de `brain/` en los commits; sin leer ni cambiar archivos .env; sin borrar fuera del worktree; sin cambiar configuracion ni hooks de agentes. Si algo exige decision, handoff `bloqueo` para claude.

**Worktree:** `C:\Users\jcgm1\Projects\resto-integracion` (agy ya lo tiene en --add-dir). Es uno solo para los dos hilos: ejecutalos en orden, `notas-carrito` primero y despues `panel-tiempo-real`, cada uno en su rama nueva desde `origin/main` (`1f28866`), independiente de la otra. Comandos de agy en forma simple (ver Protocolo, Permisos de agy).
