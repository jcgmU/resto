# ADR: reservas vencidas al borrar una mesa

- **Fecha:** 2026-12-04
- **Estado:** aceptado. Lo propuso planner en el plan de `baja-mesa-reservas`, claude lo aprobó y está fusionado en el PR 12.

## Decisión

1. **Las reservas vencidas no bloquean el borrado.** Una reserva activa de hace más de 2 horas no impide borrar su mesa. Las futuras, y las de hace menos de 2 horas, siguen dando 409 `TABLE_HAS_ACTIVE_RESERVATION`.
2. **Las reservas vencidas se cancelan al borrar la mesa,** en el mismo script de Redis. Así no queda ninguna reserva activa en una mesa borrada. `ReservationStatus` no tiene el estado "no se presentó"; añadirlo sería otra decisión.
3. **Solo bloquean las reservas que siguen en esa mesa.** Una reserva movida a otra mesa sigue en la lista de la antigua, así que se comprueba su `tableId`.
4. **Reserva y mesa se comprueban en un solo paso.** Una reserva activa solo se guarda si su mesa existe y no está borrada. Cancelar o sentar una reserva no lo exige.
5. **Se comparan instantes en UTC, como texto ISO.** Si `reservedFor` tiene un formato inesperado, la reserva bloquea por precaución.
