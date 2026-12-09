---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: terminal-modificadores
ronda: 1
creado: 2026-12-07T16:13:03
criterios_de_aceptacion:
  - "Desde la terminal de mesero se puede enviar a cocina un plato con modificador obligatorio, eligiendo el modificador"
  - "Si el envio falla, el mesero ve un aviso claro y no se queda sin saber que paso con las lineas del carrito"
  - "Los platos sin modificadores se envian igual que antes"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Verificaciones/2026-12-07-1525-verificacion.md"
  - "origin/feat/roles-y-monitor (a18aa29)"
---

# objetivo - terminal-modificadores

El usuario aprobo hoy corregirlo. Fallo: la terminal de mesero no envia platos con modificador obligatorio (400 MODIFIER_REQUIRED), no muestra aviso y deja la linea en el carrito.

- No interrumpe restaurar-como-estaba: termina primero la revision de la entrega 3. El plan de esta correccion va a agy cuando quede libre, antes de la entrega 4.
- Mira primero como lo hacia la rama a18aa29 y como lo hace la PWA; reutiliza ese selector y ese estilo. Si exige un diseno que no existe en ninguno de los dos, mandame un bloqueo antes de implementarlo.
- Solo este fallo: nada mas.
