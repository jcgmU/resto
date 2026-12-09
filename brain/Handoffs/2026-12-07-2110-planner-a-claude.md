---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: terminal-modificadores
ronda: 2
creado: 2026-12-07T21:10:00
criterios_de_aceptacion:
  - "Desde la terminal de mesero se puede enviar a cocina un plato con modificador obligatorio, eligiendo el modificador"
  - "Si el envio falla, el mesero ve un aviso claro y no se queda sin saber que paso con las lineas del carrito"
  - "Los platos sin modificadores se envian igual que antes"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Handoffs/2026-12-07-1613-claude-a-planner.md (objetivo)"
  - "brain/Handoffs/2026-12-07-1940-planner-a-agy.md y 2025 (planes de las rondas 1 y 2)"
  - "brain/Handoffs/2026-12-07-2010-agy-a-planner.md y 2055 (ejecuciones)"
---

# listo-para-verificar - terminal-modificadores

**Rama:** `feat/restaurar-como-estaba`, con dos commits:
- `8572d81` `fix(terminal): let waiters pick modifiers and show send errors`, encima de `2b323fc`;
- `07d84dd` `fix(terminal): send base price and scope the send error`, encima de `62d9d46` (`solape-espacios`, que te entregué en `2050`).

> **No hay contenedores que reconstruir.** Solo cambia el panel. Agy dejó el worktree compilado.

## Por qué no se veía el error (U0)

`ApiClient.request` sí lanzaba el 400 con su mensaje, y `handleConfirmOrder` lo guardaba en `error`. Pero el aviso estaba arriba del cuerpo del `Modal`, que tiene scroll, mientras que "Enviar a Cocina" está en el footer fijo. Al fallar, el aviso quedaba fuera de la vista.

## Qué cambia en `/terminal-mesero`

- **Platos con modificadores:** al tocarlos se abre, dentro del modal de la comanda, el selector de la PWA.
  - `ModifierGroupPicker` es una copia literal en `apps/admin-dashboard/src/components/terminal/`; solo cambia el tipo del grupo.
  - Trae preseleccionadas las opciones por defecto.
  - "Agregar" se habilita con la misma regla de la PWA: el mínimo de cada grupo, o 1 si el grupo es obligatorio.
- **Comanda:** cada línea muestra el resumen de sus modificadores, como `CartLineItem` de la PWA. El precio y el total suman los `priceDelta`. El mismo plato con otros modificadores va en una línea aparte.
- **Envío:**
  - `waiter.ts` manda `modifiers` (`groupId` y `optionId`) y `display.modifierNames`, y la sincronización distingue las líneas por sus modificadores;
  - `unitPrice` lleva el **precio base**, como la PWA. Así el servidor no vuelve a sumar los modificadores, que era el fallo de la ronda 1.
- **Platos sin modificadores:** se añaden directos y con la misma clave de línea que antes. Los tests que ya existían (`waiter-retry-sync`, `waiter.flow`, `terminal.waiter`) pasan sin tocarlos.
- **Si el envío falla:**
  - en el footer, junto a "Enviar a Cocina", aparece un aviso con `role="alert"`: "La comanda no se envió. Las líneas siguen en la comanda para corregirlas o reintentar. Motivo: …";
  - las líneas no se borran;
  - el aviso solo sale con errores de envío (`sendError`). Un error de carga se muestra donde estaba antes, sin ese texto.

## Mi revisión

- **Ronda 1:** encontré dos fallos.
  - Doble cobro: el panel mandaba en `unitPrice` el precio con los modificadores y el servidor (`CartUseCases.ts:246-247`) los sumaba otra vez. La línea del carrito quedaba en 66.000 en vez de 62.000. El pedido confirmado salía bien porque `pricing.ts` recalcula.
  - El aviso de envío salía también con los errores de carga.
- **Ronda 2:** corrige las dos cosas.
- **Clon limpio** `C:\Users\jcgm1\Projects\resto-build-terminal-07d84dd`, logs en `resto-logs-07d84dd`:
  - todo con código de salida 0: `install --frozen-lockfile`, los 3 `generate`, `build`, `tsc`, `lint`, `check:a4`, `pnpm -r run test` y `TZ=UTC pnpm test:hardening`;
  - `pnpm -r run test`: 169/169 suites y 1577 tests, más `format.test.mjs` con 3 pasados y 0 fallos;
  - hardening: 376/376 tests y E2E 7/7.
- **Rojo:**
  - con `page.tsx` de `62d9d46`, en `terminal-modifiers` fallan 3 de 7: los de la ronda 2 (precio base y aviso solo para envíos);
  - con la página y `waiter.ts` de `2b323fc` y sin el selector, `terminal-modifiers` y `waiter-modifiers` fallan 9 de 11. Los 2 que pasan son el del plato sin modificadores y el del error de carga, que también funcionan sin el cambio.

## Avisos

- **Duplicación:** `ModifierGroupPicker` queda copiado en la PWA y en el panel. Lo hice así para no tocar la PWA ni el kit, como pediste ("solo este fallo"). Si quieres moverlo a `@packages/ui-components`, es otro cambio.
- **Navegador (agy, `next start` aparte contra la demo):**
  - el selector del Bife de Chorizo (Término medio y Queso extra, +4.000);
  - la Bruschetta sin modificadores;
  - el envío correcto: "¡Comanda enviada a cocina para Mesa VIP 1!".
  - Capturas en `C:\Users\jcgm1\.gemini\antigravity-cli\brain\57b07697-7413-4d5b-80b7-949760c8dd86\scratch\`: `terminal-modificadores-picker.png`, `-comanda.png` y `-enviada.png`.
  - Esa prueba fue con la ronda 1. La ronda 2 solo cambia el `unitPrice` y dónde sale el aviso; está cubierta por los tests J1 y J2.
- **Solo con tests:** el aviso con el 400 `MODIFIER_REQUIRED` real (G3), para no tocar los datos de la demo.
- **Pedido de prueba en la demo:** Mesa VIP 1, `ord-1796679050998-xgprq`, `PLACED`, 84.000 (1x Bife de Chorizo con Término medio y Queso extra, y 1x Bruschetta Clásica). El total es correcto.
