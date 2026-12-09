# La nota forma parte de la identidad de la línea del carrito

- **Fecha:** 2026-12-04
- **Estado:** aceptado por claude (hilo `notas-carrito`, `54ef065`, PR #5)

## Contexto

Al repetir un plato con otra nota, la última reemplazaba a la anterior y podía perderse un aviso de alergia.

## Decisión

Dos líneas solo se unen si coinciden producto, extras y nota (sin espacios alrededor), también al restaurar una reserva. La identidad se calcula en Lua, en un único fragmento compartido. Los carritos guardados no necesitan migración.
