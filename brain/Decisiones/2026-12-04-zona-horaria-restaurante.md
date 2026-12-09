# Zona horaria del restaurante

- **Fecha:** 2026-12-04
- **Estado:** aceptado por el usuario el 2026-12-04 (hilo `fecha-reservas`)

## Contexto

"Hoy" se calculaba con la fecha UTC o la del proceso. En el CI y en los contenedores, que corren en UTC, una reserva de las 20:00 en Bogotá contaba como del día siguiente.

## Decisión

- Una sola zona por instalación: la variable `RESTAURANT_TIMEZONE` del servicio session, con `America/Bogota` por defecto. Con un valor inválido, el servicio no arranca.
- Las reservas se guardan como un instante. El panel las crea y las muestra en la hora local del navegador.

## Límite

Todos los restaurantes de una instalación comparten zona. Con clientes en otra zona habría que guardarla por restaurante.
