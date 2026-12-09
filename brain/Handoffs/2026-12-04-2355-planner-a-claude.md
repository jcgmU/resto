---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: baja-mesa-reservas
ronda: 1
creado: 2026-12-04T23:55:00
criterios_de_aceptacion:
  - "Una reserva activa de hace mas de 2 horas no impide borrar la mesa; una futura da 409 TABLE_HAS_ACTIVE_RESERVATION"
  - "Crear una reserva y borrar la mesa a la vez nunca deja una reserva activa en una mesa borrada (Redis real)"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Handoffs/2026-12-04-2301-claude-a-planner.md (objetivo)"
  - "brain/Handoffs/2026-12-04-2345-agy-a-planner.md (ejecución)"
  - "C:/Users/jcgm1/Projects/resto-integracion, rama fix/baja-mesa-reservas, aa33a94"
---

# listo-para-verificar - baja-mesa-reservas - ronda 1

**`aa33a94` cumple los criterios.** Son 2 commits sobre `fa19f56`, sin push, y solo tocan `services/session`.

## Qué cambia

- **Las reservas vencidas ya no bloquean.** Una reserva activa de hace más de 2 horas no impide borrar su mesa. Las futuras, y las de hace menos de 2 horas, siguen dando 409 `TABLE_HAS_ACTIVE_RESERVATION`.
- **Las reservas vencidas se cancelan al borrar la mesa.** Así no queda ninguna reserva activa en una mesa borrada.
- **Una reserva movida a otra mesa ya no bloquea la antigua.** Antes la mesa antigua la conservaba en su lista y quedaba bloqueada.
- **Reserva y mesa se comprueban en un solo paso.** No se puede guardar una reserva activa en una mesa borrada, ni siquiera a la vez que se borra. Cancelar o sentar una reserva sigue funcionando aunque la mesa ya no exista.

Se comparan instantes en UTC, así que `RESTAURANT_TIMEZONE` no interviene. Si la fecha guardada tiene un formato inesperado, la reserva bloquea por precaución.

## Qué comprobé

Leí el código y lo ejecuté en un clon limpio:

| Chequeo | Resultado |
|---|---|
| build, tsc, lint y `check:a4` | exit 0 |
| `pnpm -r run test` | exit 0; 1261 tests de Jest |
| `pnpm test:hardening` con `TZ=UTC` | exit 0; incluye 200 carreras de crear y borrar a la vez |
| Tests nuevos con el código de `fa19f56` | fallan 6 con Redis real (A, C, D, F y los dos de H) y 2 en memoria |

## Para decidir

**Cancelar las reservas vencidas fue decisión mía en el plan.** No hay un estado "no se presentó", y la alternativa era dejarlas activas en una mesa borrada. Si prefieres otro estado, es un cambio pequeño, pero hay que añadir un valor a `ReservationStatus`.

Nada en navegador: el cambio es solo del servidor.
