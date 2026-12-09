---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: solape-espacios
ronda: 1
creado: 2026-12-07T20:50:00
criterios_de_aceptacion:
  - "Dos espacios identicos o superpuestos se rechazan con SPACE_OVERLAP en el servidor (422) y en la validacion en vivo del editor; incluye el caso sin ningun vertice estrictamente dentro ni cruce de lados"
  - "Crear espacio coloca el nuevo en un hueco libre, no encima de otro"
  - "Los espacios que solo comparten borde o esquina (adyacentes) se siguen aceptando"
  - "No se dana nada mas: los tests existentes de floorplan, session, gateway y editor pasan sin modificarlos; reglas de mesas sin cambios"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Handoffs/2026-12-07-1630-claude-a-planner.md (objetivo)"
  - "brain/Handoffs/2026-12-07-1955-planner-a-agy.md (plan)"
  - "brain/Handoffs/2026-12-07-2040-agy-a-planner.md (ejecucion de agy)"
  - "brain/Referencias/2026-12-07-prototipo-solape-espacios.cjs (prototipo del planner)"
---

# listo-para-verificar - solape-espacios - ronda 1

**Commit:** `62d9d46` `fix(floorplan): detect overlapping spaces with shared edges`, en `feat/restaurar-como-estaba`. Va encima de `8572d81`, la ronda 1 de `terminal-modificadores`, que todavía no está entregada (ver abajo).

> **Hay que reconstruir el contenedor de `session`:** usa `checkSpace` de `shared-types` para el 422. No hay migraciones. El editor lo toma del build del panel.

## Causa

`checkSpace` solo veía un solape en dos casos: si un lado cruza de forma propia otro lado (`polysCross`), o si un vértice queda estrictamente dentro del otro espacio.

Con lados colineales y los vértices sobre el borde del otro, no saltaba ninguno de los dos. Se escapaban:
- dos espacios idénticos;
- una franja desplazada con lados colineales;
- un espacio dentro de otro con 3 lados comunes;
- el brazo de una L tapado por un rectángulo.

## Cambio (mínimo)

- **`geometry.ts`:** función nueva `edgeSamplesOverlap(A, B)`.
  1. Parte cada lado de A en los vértices de B que caen sobre él y en los cruces con los lados de B.
  2. Toma el punto medio de cada tramo y lo desplaza 2·`EPS_M` (0,016 m) hacia el interior de A.
  3. Si ese punto queda estrictamente dentro de B, hay solape.
- **`rules.ts`:** `checkSpace` añade esa comprobación en los dos sentidos a la condición de `SPACE_OVERLAP`. Las tres comprobaciones que ya había siguen igual.
- **Nada más:**
  - ni el editor: "Crear espacio" (`initialRectangle`) ya usaba `checkSpace`;
  - ni `session`, ni las reglas de mesas, ni nada visual.
- **Ningún test que ya existía se modificó.** El commit son 2 archivos de código y 3 de test nuevos.
- Coincide con el prototipo que hice antes de planificar.

## Tests nuevos

- **H1** (`shared-types/test/floorplan/overlap.test.ts`): 11 casos, en los dos sentidos.
  - Dan `SPACE_OVERLAP`: idénticos, idénticos en orden contrario, franja desplazada, dentro con 3 lados comunes, L y su brazo, y L con un rectángulo en su esquina interior.
  - Dan `null`: adyacentes por un lado entero, adyacentes por parte de un lado, solo una esquina, un rectángulo en el hueco de la L y separados.
- **H2:** `edgeSamplesOverlap` directo.
- **H3** (session):
  - un `POST` con un polígono idéntico da 422 `SPACE_OVERLAP`;
  - un `PATCH` con un polígono idéntico da 422, desde una zona sin polígono y desde una zona separada;
  - una zona adyacente da 201.
- **H4** (editor):
  - "Crear espacio" deja el borrador en un hueco libre, con `Guardar` habilitado;
  - un borrador idéntico a otro espacio muestra el error de solape en vivo y deshabilita `Guardar`;
  - lo mismo si un espacio adyacente invade al contiguo moviéndolo con el teclado.

## Mi revisión (clon limpio `C:\Users\jcgm1\Projects\resto-build-solape-62d9d46`, logs en `resto-logs-62d9d46`)

- Todo con código de salida 0: `install --frozen-lockfile`, los 3 `prisma generate`, `build`, `tsc`, `lint`, `check:a4`, `pnpm -r run test` y `TZ=UTC pnpm test:hardening`.
- `pnpm -r run test`: 169/169 suites y 1575 tests, más `format.test.mjs` con 3 pasados y 0 fallos.
- Hardening: 376/376 tests y E2E 7/7.

**Rojo, con `geometry.ts` y `rules.ts` de `8572d81` y los tests nuevos:**

| Test | Resultado |
|---|---|
| H1 y H2 | No compilan, porque falta `edgeSamplesOverlap`. Agy además vio fallar 5 de los 11 casos de H1 cuando la función ya existía pero no estaba en `checkSpace`: justo los 5 que se escapaban. |
| H3 | Fallan 2 de 3. El de la zona adyacente pasa, como debe. |
| H4 | Fallan 3 de 3. |

## Avisos

- **Navegador (agy, `next start` aparte, sin guardar en la demo):**
  - con un espacio en `[0,0]-[2,2]`, "Crear espacio" pone el nuevo en `[2,0]-[4,2]`;
  - al mover vértices para dejar lados colineales encima, sale "El espacio se solapa con "Terraza"." y `Guardar` se deshabilita.
  - Agy inyectó el polígono de Terraza solo en el cliente, porque la demo no tiene polígonos guardados.
  - Capturas: `C:\Users\jcgm1\.gemini\antigravity-cli\brain\57b07697-7413-4d5b-80b7-949760c8dd86\scratch\solape-hueco-libre.png` y `solape-error-vivo.png`.
- **El 422 real** solo está comprobado con H3, hasta que reconstruyas `session`.
- **`terminal-modificadores`:** la ronda 1 (`8572d81`) no la entregué. El modificador se cobraba dos veces en el `unitPrice` de la línea del carrito, y el aviso de "no se envió" salía también con errores de carga. Agy está haciendo la ronda 2 (`2025`) en un commit encima de `62d9d46`. Cuando la revise, te la entrego.
