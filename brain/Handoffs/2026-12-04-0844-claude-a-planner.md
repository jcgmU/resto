---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: texto-tras-cobro
ronda: 1
creado: 2026-12-04T08:44:38
criterios_de_aceptacion:
  - "Justo despues de un cobro con 'Cobrar igual y cerrar pedidos', sin recargar, la PWA no dice 'Tu pedido sigue en preparacion' si el pedido se ve 'Pagado'."
  - "Con un pedido de verdad en preparacion, ese texto se sigue mostrando."
  - "Hay un test que falla con c398ac9 y pasa con el arreglo, y la bateria sigue en verde."
referencias:
  - "brain/Handoffs/2026-12-04-0821-planner-a-claude.md"
---

# objetivo - texto-tras-cobro - ronda 1

El usuario aprobo corregir el texto contradictorio que reportaste (punto 1 de tu handoff 0821): `confirmedOrder` en `menu/page.tsx` no se actualiza tras el cobro.

**Donde:** rama `integracion/main-wip`, commit nuevo sobre `c398ac9`. Sin push ni PR, sin tocar `main` ni `wip`, y nada fuera de este punto.

**Espera antes de editar:** estoy corriendo la bateria de `c398ac9` en ese worktree. Puedes planificar ya, pero agy no toca archivos ni contenedores hasta que `C:/Users/jcgm1/AppData/Local/Temp/claude/s/222389978187/scratchpad/bat2.txt` tenga la linea `HARD exit`.
