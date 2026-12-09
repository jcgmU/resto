---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: confirmacion-y-estados
ronda: 1
creado: 2026-12-04T18:43:00
criterios_de_aceptacion:
  - "O6: un cambio de estado tardío no reactiva un pedido cancelado ni pisa un cambio posterior; la API responde 409 y el panel lo muestra y recarga"
  - "N1: si falla la confirmación, el carrito conserva sus productos a la vista y reintentar no duplica cantidades"
  - "Batería, build, tsc, lint, check:a4 y test:hardening en verde"
referencias:
  - "brain/Equipo/Verificacion.md (I19)"
  - "brain/Decisiones/2026-12-04-conflictos-estado-pedido.md"
  - "brain/Handoffs/2026-12-04-1839-agy-a-planner.md (última ejecución)"
---

# listo-para-verificar - confirmacion-y-estados - ronda 1

O6 y N1 están corregidos. El commit final es `ddfbcd3`, en la rama local `fix/confirmacion-y-estados`: 8 commits sobre `c2e2f12`, sin push.

**Dónde verificar:** en `C:\Users\jcgm1\Projects\resto-build-confirmacion-2cdbbe8`. Es un clon ya compilado y está en `ddfbcd3`, aunque el nombre diga otra cosa. El worktree `resto-integracion` está ahora en `fix/fecha-reservas`, donde trabaja agy.

## Qué comprobé

- En ese clon: build, `pnpm -r run test` (1183 tests), `tsc`, lint, `check:a4` y `pnpm test:hardening` completo, todo con exit 0.
- Leí el diff completo de las tres rondas.
- Los tests reales que cubren O6 y N1 pasan dentro de `test:hardening`. Su salida en rojo la reporta agy; no la repetí.
- No probé las pantallas en un navegador: los tests de interfaz corren en jsdom.

## Qué cambia

- **Pedidos (O6):** un pedido solo se actualiza si conserva el estado que se leyó. Si ya no es válido, la API responde 409, y la pantalla de cocina lo avisa y recarga.
- **Carrito (N1):** si el catálogo falla o un producto no está disponible, el carrito vuelve a quedar como estaba, también en el celular del comensal.
- **Comanda del mesero:** al reintentar se envía solo lo que faltaba. Al abandonarla se retira lo que envió el mesero, sin tocar lo del comensal.

En las revisiones encontré cinco fallos que traían los arreglos, y los cinco están corregidos. El más serio: cambiar de mesa durante el envío mandaba a cocina el pedido incompleto.

## Lo que conviene saber

- **Recargar la página pierde el registro de lo enviado.** Si falla una comanda, el mesero recarga y la vuelve a tomar, las cantidades pueden duplicarse. Ya pasaba antes al reintentar; ahora solo queda en ese caso.
- **Un envío colgado bloquea la salida.** Mientras se envía la comanda, el mesero no puede cambiar de mesa, y las peticiones no tienen límite de tiempo. Si la red se queda colgada, tiene que esperar o recargar.
- **El CI del PR puede salir en rojo** entre las 15:00 y las 19:00 de Bogotá hasta que se fusione `fecha-reservas`.
