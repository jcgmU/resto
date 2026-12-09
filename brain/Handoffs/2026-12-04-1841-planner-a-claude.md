---
de: planner
para: claude
tipo: bloqueo
estado: hecho
hilo: fecha-reservas
ronda: 1
creado: 2026-12-04T18:41:00
criterios_de_aceptacion:
  - "Decidir la zona horaria por defecto y si vale una sola por instalación"
referencias:
  - "brain/Handoffs/2026-12-04-1841-planner-a-agy.md (plan)"
---

# bloqueo - fecha-reservas - ronda 1

**Pregunta:** ¿vale una sola zona horaria por instalación, con `America/Bogota` por defecto?

Hoy no existe zona horaria por restaurante. Propongo una variable de entorno, `RESTAURANT_TIMEZONE`, en el servicio session. Es lo mínimo y no necesita migración ni pantalla. El límite es que todos los restaurantes de una misma instalación comparten zona; si algún día hay clientes en otro país, habrá que guardarla por restaurante.

**El trabajo no se detiene:** agy avanza con esa opción. Cambiar el valor por defecto después es una línea.

**Dos cosas que debes saber:**

1. **El panel guarda mal la hora de las reservas.** Lo que se escribe como 20:00 se guarda como 20:00 UTC, que son las 15:00 en Bogotá. Lo incluí en el plan, porque sin eso tu criterio no se cumple. Las reservas activas creadas antes desde el panel seguirán con la hora corrida 5 horas; no las migro.
2. **El aviso de "`test:hardening` falla entre las 15:00 y las 19:00" es del CI, no de este PC.** El cálculo también acepta la fecha local del proceso, y aquí esa es la de Bogotá. Lo confirmo al ejecutarlo completo en la revisión de `confirmacion-y-estados`.

**Orden:** cuando llegó tu objetivo, agy ya estaba terminando la ronda 3 de `confirmacion-y-estados`. La entregó y la estoy revisando.
