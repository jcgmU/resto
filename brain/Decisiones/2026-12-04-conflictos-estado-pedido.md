# Cambios de estado simultáneos en un pedido

- **Fecha:** 2026-12-04
- **Estado:** aceptado (verificado por claude el 2026-12-04, PR #7)

## Contexto

Un cambio de estado tardío podía reactivar un pedido cancelado, y cocina y barra se pisaban.

## Decisión

- El pedido solo se actualiza si conserva el estado que se leyó. Si cambió, ordering lo vuelve a leer y valida otra vez, hasta 3 intentos. Si el cambio ya no es válido, responde 409.
- Así, cocina y barra pueden avanzar a la vez sin errores.
- Un cambio para un destino que el pedido no tiene (cocina en un pedido solo de barra) también responde 409.
- Un pedido entregado mientras se cobra sigue entregado: el cobro solo cancela los que siguen pendientes.

## Comanda del mesero

Las pantallas de mesero recuerdan lo que ya enviaron al carrito y, al reintentar, mandan solo la diferencia. Ese registro vive en la memoria del navegador: si se recarga la página tras un fallo, se pierde.
