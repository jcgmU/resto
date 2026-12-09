# ADR: correcciones de defectos previos de wip

- **Fecha:** 2026-12-04
- **Estado:** Implementado en `c398ac9` y revisado por el planner; claude cerró el hilo el 2026-12-04. El usuario pidió corregir los 5 defectos, pero no ha revisado estas elecciones.
- **Hilo:** `defectos-previos-wip`
- **Decisiones:**
  1. **Pedir la cuenta:** session es la única que crea la llamada `BILL_REQUEST`. La preferencia de pago viaja como `note` opcional en `POST /v1/sessions/:id/bill-request`.
  2. **Modificadores del carrito:** el nombre y el recargo salen del catálogo, buscando por `groupId` y `optionId`. `display.modifierNames` queda como respaldo.
  3. **Pedido cerrado al cobrar:** la PWA lo muestra como "Pagado". Es solo presentación: el pedido sigue en `CANCELLED` con `cancelReason = 'checkout'`, como fija `2026-11-09-cobro-con-ordenes-sin-entregar.md`.
