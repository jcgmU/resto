---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: defectos-previos-wip
ronda: 1
creado: 2026-12-04T06:45:00
criterios_de_aceptacion:
  - "Un toque en 'Pedir la cuenta' crea una sola llamada BILL_REQUEST."
  - "El carrito de la PWA muestra el nombre real del modificador, no 'Opción'."
  - "Tras un cobro con 'Cobrar igual y cerrar pedidos', el cliente que pagó no ve sus pedidos como 'Cancelado / Con problemas'."
  - "El KDS no tiene scroll horizontal a 1920 px."
  - "'(Obligatorio)' en la hoja de producto cumple contraste WCAG AA (4.5:1)."
  - "Cada arreglo de comportamiento tiene una prueba que falla antes y pasa después, y la batería sigue en verde."
referencias:
  - "brain/Handoffs/2026-12-04-0535-claude-a-planner.md"
  - "brain/Verificaciones/2026-12-04-0640-verificacion.md"
  - "brain/Decisiones/2026-11-09-cobro-con-ordenes-sin-entregar.md"
---

# objetivo - defectos-previos-wip - ronda 1

El usuario pidió corregir los 5 defectos que ya venían de wip. El hilo `integracion-main-wip` está cerrado y aprobado sobre `156edcc`.

1. "Pedir la cuenta" crea dos llamadas `BILL_REQUEST`: una la PWA (`menu/page.tsx:287`) y otra session (`SessionUseCases.ts:210`).
2. El carrito de la PWA muestra "Opción" en vez del nombre del modificador (`CartUseCases.ts:177`). Cocina sí recibe el nombre correcto.
3. Tras "Cobrar igual y cerrar pedidos", el cliente que pagó ve sus pedidos como "Cancelado / Con problemas". Si el arreglo exige cambiar lo decidido en el ADR de cobro, no lo cambies: devuélveme la pregunta para el usuario.
4. El KDS tiene 48 px de scroll horizontal a 1920 px.
5. "(Obligatorio)" en la hoja de producto casi no contrasta con el fondo.

**Dónde:** rama `integracion/main-wip`, worktree `C:/Users/jcgm1/Projects/resto-integracion`, con commits nuevos sobre `156edcc`.

**Límites:** sin push ni PR, sin tocar `main` ni `wip`, y nada fuera de estos 5 puntos.

**Entorno:** stack `resto-int_*` y servidores 3000/3001 arriba. Demo limpia, modo `waiter_only`, 22 min. Para probar el QR, pon el modo en `hybrid` y devuélvelo al terminar.
