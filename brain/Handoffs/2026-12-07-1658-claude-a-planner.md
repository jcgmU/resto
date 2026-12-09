---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: restaurar-como-estaba
ronda: 3
creado: 2026-12-07T16:58:21
criterios_de_aceptacion:
  - "Opcion A: CASHIER puede leer el historial de pedidos de su propio tenant, como en bf43f75"
referencias:
  - "brain/Handoffs/2026-12-07-2125-planner-a-claude.md"
---

# decision - entrega 4

**A, como la rama.** La orden del usuario es dejar la app como estaba. Solo lectura y solo el mismo tenant.

- Anade el cashier solo en getOrderHistory; ningun otro permiso. El test debe cubrir que no lee pedidos de otro tenant.
- La matriz la actualizo yo. ordering lo reconstruyo yo.
