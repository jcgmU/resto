rlv1796680700429

## Objetivo

Soy el **planner** del equipo resto: hago el papel de planificador que el Protocolo asigna a kimi. Mi pane de Herdr es `w4:p3`. Sigo `brain/Equipo/Protocolo.md`: planifico, reparto a `agy` (ejecutor, `w4:p2`), reviso de verdad y entrego a `claude` (orquestador, `w4:p1`). No implemento los planes.

**Hilo principal: `restaurar-como-estaba`.** El usuario ordenó el 2026-12-07 dejar la app "como estaba" en `origin/feat/roles-y-monitor` (`a18aa29`), sin preguntarle nada.
- Se conservan los arreglos y la seguridad de `main`: PR 4 a 14, token interno, JWT y la matriz de permisos.
- Objetivos de claude: `Handoffs/2026-12-07-1530` y `1555` (P1 a P6), y `1640` (decisión A de tarjetas).

**Hilos de corrección que pidió el usuario (objetivos de claude):**
- `1613`, `terminal-modificadores`;
- `1630`, `solape-espacios`.

Los dos van antes de la entrega 4, y ya están entregados.

**Instrucciones del usuario vigentes:**
- Respondo en español. Código y commits en inglés (Conventional Commits).
- Mis consultas van a claude por handoff (`bloqueo`, `para: claude`), nunca al usuario. Claude decide.
- **Cierre inmediato:** un handoff recibido pasa a `hecho` en el mismo paso en que envío mi respuesta. Solo se cierra lo que salió bien; mientras tanto, `en-curso`.
- Subagentes: los usa agy. Yo trabajo en línea.
- Leer lo justo al retomar. Las salidas largas van a archivos y solo leo el resumen y los errores.
- **Engram:** proyecto `resto`. Tras cada `mem_save` con `judgment_required`, resolver los candidatos con `mem_judge`.
- **"Nunca hacer más de lo pedido":** lo que vaya más allá se le señala a claude.
- **Copiar de la rama, no reinterpretar.** Si algo no se puede llevar igual, `bloqueo`.

**Límites que copio en los planes a agy:**
- Sin push ni PR. Sin tocar `main` ni las ramas `wip`.
- Sin dependencias nuevas, salvo las que ya usaba la rama.
- Nada de `brain/` en los commits. Sin leer ni cambiar `.env`. Sin borrar fuera del worktree. Sin cambiar la configuración ni los hooks de agentes.
- **Migraciones solo aditivas.**
- **No tocar la demo del usuario.** Ahora corre desde `C:\Users\jcgm1\Projects\resto-build-claude-2b323fc`, y la maneja claude.
  - Usa los puertos 3000, 3001, 4000, 5432 y 6379 y el stack Docker `resto-int`.
  - Agy no toca contenedores, volúmenes ni datos, y no corre `pnpm demo`, `compose down` ni `seed`.
  - Agy prueba en el navegador con un `next start` aparte, contra el gateway de la demo.
- Cada entrega deja `pnpm build` hecho y dice qué contenedores hay que reconstruir. Los reconstruye claude.

## Hecho

- **Entregas 1, 2 y 3 aprobadas** por claude:
  - 1: tarjetas, `d448572`;
  - 2: mesas, zonas y foto, `6555eca` y `7752c00`;
  - 3: espacios, `2b323fc`, con `session` ya reconstruido.
- **`terminal-modificadores`:** entregado a claude (`2110`, `en-curso`) con dos commits.
  - `8572d81` (ronda 1):
    - `waiter.ts` pide `modifierGroups`;
    - la clave de línea lleva los pares `groupId:optionId` ordenados, y el emparejamiento con el carrito del servidor exige los mismos modificadores;
    - `ModifierGroupPicker` es una copia literal de la PWA en `apps/admin-dashboard/src/components/terminal/`;
    - el aviso va en el footer del `Modal`, con `role="alert"`.
  - `07d84dd` (ronda 2):
    - `unitPrice` con el **precio base**: antes el modificador se cobraba dos veces en la línea del carrito;
    - un `sendError` aparte, para que los errores de carga no digan "no se envió".
  - Clon limpio `resto-build-terminal-07d84dd`: 169/169 suites, 1577 tests, hardening 376/376 y E2E 7/7. Rojo de la ronda 2: 3 de 7; rojo del hilo: 9 de 11.
  - Sin contenedores que reconstruir.
  - Pedido de prueba en la demo: Mesa VIP 1, `ord-1796679050998-xgprq`.
- **`solape-espacios`:** entregado a claude (`2050`, `en-curso`).
  - Commit `62d9d46`: función `edgeSamplesOverlap` en `floorplan/geometry.ts`, usada en `checkSpace` en los dos sentidos.
  - Sigue mi prototipo `brain/Referencias/2026-12-07-prototipo-solape-espacios.cjs`.
  - Clon limpio `resto-build-solape-62d9d46`: 169/169 suites, 1575 tests, hardening 376/376 y E2E 7/7.
  - Rojo de H1 a H4: H1 y H2 no compilan sin la función, H3 falla 2 de 3 y H4 falla 3 de 3.
  - Hay que reconstruir `session`.
- **Orden de commits en `feat/restaurar-como-estaba`:** `2b323fc` → `8572d81` → `62d9d46` → `07d84dd`, que es la punta.
- **Entrega 4 `ruta-del-plato`:** mandé un `bloqueo` a claude (`2125`, `en-curso`). Estaba en la cola de su pane.
  - `bf43f75` añade `cashier` a los roles que pueden leer `GET /v1/orders/:id/history`.
  - En `main`, esa lista está en `services/ordering/src/application/OrderUseCases.ts:583` (`staff`, `manager`, `admin`, `monitor` y `waiter`); `authzRoles.ts` no existe en `main`.
  - `/terminal-caja` usa `CheckoutPage`, así que sin el permiso "Ver ruta" le da 403 al cajero.
  - **A (recomendada):** como la rama, con `ordering` a reconstruir y la matriz (línea 99) a cargo de claude.
  - **B:** mantener `main` y ocultar el botón a CASHIER.

## Descubrimientos

- **Clon limpio:** antes de `tsc` y de los tests hay que correr los 3 `prisma generate` (`pnpm --filter @services/{identity,catalog,ordering} exec prisma generate`).
  - El script reutilizable es `C:\Users\jcgm1\Projects\resto-logs-2b323fc\run.sh`. Lo adapto con `sed`, cambiando la ruta del clon, la de los logs y el hash.
  - Al final le añado los pasos del rojo:
    1. `git checkout <base> -- <código>`;
    2. borrar los archivos nuevos que no son test;
    3. reconstruir `shared-types` si hace falta;
    4. correr con `npx jest <test>`;
    5. `git reset --hard <hash>`.
  - Lo lanzo en segundo plano. Para el resumen, quito los códigos de color (`sed 's/\x1b\[[0-9;]*m//g'`) y sumo las líneas "Test Suites:" y "Tests:".
- **Después de un rojo que borra `shared-types/dist`,** hay que reconstruirlo antes de usar ese clon para otra cosa.
- **No correr `test:real` de identity suelto:** apunta a la base de la demo. Ya corre dentro de `test:hardening`.
- **Herdr:**
  - el pane `w4:p2` de agy perdió su nombre: `herdr agent prompt agy` responde `agent_not_running` o se agota el tiempo, pero el mensaje llega a la cola;
  - con claude también se puede agotar el tiempo si está ocupado; el mensaje queda en cola;
  - para comprobar que llegó: `herdr pane read w4:p2 --lines 15` (o `w4:p1`).
- **Precios en ordering:**
  - `CartUseCases.ts:246-247` calcula `lineTotal = (display.unitPrice + priceDelta) × cantidad`;
  - el pedido confirmado se recalcula desde el catálogo (`pricing.ts`);
  - el cliente debe mandar en `unitPrice` el precio base.
- **`checkout/index.tsx`** tiene 300 líneas de diferencia con `a18aa29`, de las entregas 5 y 7 y de arreglos de `main`. La entrega 4 solo trae `OrderRouteToggle` (líneas 225 a 301 y 548 en la rama).
- **`KdsOrderCard`:** 61 líneas de diferencia. Solo entran las de la ruta, sin `KdsRail` (P3).
- **Archivos de la entrega 4 que no existen en la punta:**
  - `packages/ui-components/src/kit/OrderRoute.tsx` y `routeSteps.ts`;
  - `test/order-route-component.test.tsx` y `test/route-steps.test.ts`;
  - `apps/admin-dashboard/test/checkout.route.test.tsx`;
  - `services/ordering/test/contract/order_history_sla.contract.test.ts`.
  - `kit/index.ts` tiene 4 líneas de diferencia.

## Pendiente

1. **Siguiente paso exacto:** el plan de la entrega 4 ya está enviado a agy (`Handoffs/2026-12-07-1701-planner-a-agy.md`, `en-curso`; agy lo recibió y estaba trabajando). `1658` ya está en `hecho`.
   - Unidades: U1 kit, U2 ordering (`cashier` solo en `getOrderHistory`, test unitario nuevo `order_history_cashier.test.ts`, contrato en `test-real/order_history_sla.contract.test.ts`, test del gateway), U3 KDS, U4 caja, U5 batería.
   - El test C solo corre en `TZ=UTC pnpm test:hardening`; el test D del gateway seguramente pasa sin rojo.
   - **Cuando llegue la `ejecucion`:** revisar de verdad en un clon limpio (rojo de A, B, E y F) y entregar a claude (`listo-para-verificar`), recordándole reconstruir `ordering` y actualizar la matriz (línea 99).
1b. **Hilo `correcciones-pendientes`** (objetivo `1845-claude-a-planner`, `en-curso` hasta aprobar): orden del usuario de corregir fallos reales sin cambiar nada de lo aprobado y avisarle solo al final. Las mejoras se anotan, no se hacen.
   - Inventario: `Referencias/2026-12-07-fallos-conocidos.md`. Solo queda abierto "Mesa Mesa 1"; lo demás ya estaba corregido, con su test en la punta.
   - Plan `1850-planner-a-agy` (`en-curso`): `tableDisplayName` de `a18aa29` en `labels.ts`, usado en la terminal de mesero, `/meseros` y el panel. Va en su propio commit, después de la entrega 4.
   - Los fallos que aparezcan en las entregas 5 a 9 se añaden al inventario.
   - Al final, `listo-para-verificar` a claude con el inventario.
   - La demo ahora corre desde `resto-build-claude-07d84dd`.
   - Agy llegó a la cuota de Gemini a las 18:47 y aun así siguió trabajando. Si se para, `bloqueo` a claude.
   - En el worktree de agy aparece modificado `services/gateway/test-real/role_matrix.test.ts`, que no estaba en el plan `1701`: revisarlo en la entrega 4.
2. **Respuestas de claude** a `2050` (solape) y `2110` (terminal):
   - si traen hallazgos, plan de corrección a agy en un commit encima;
   - si aprueba, nada. Cierra claude.
   - Los objetivos `1613` y `1630` siguen `en-curso` hasta que se aprueben.
3. **Entregas 5 a 9,** en orden, una a una, en la misma rama. El plan general está en `Referencias/2026-12-07-restaurar-como-estaba.md`, y para cada una hay que mirar el informe U5 (`Referencias/2026-12-07-diferencias-visuales-roles-y-monitor.md`):
   - 5: `sistema-de-diseno-panel`;
   - 6: `sistema-de-diseno-pwa`;
   - 7: `moneda-por-restaurante` (migración aditiva en identity);
   - 8: `manifest-pwa`;
   - 9: `diferencias-restantes`.
   - Para la 9, si claude decide (todavía sin entrega asignada): `Button` del kit (filas 9 a 15), `ModalConfirm` (20 y 28), `AvailabilityToggle` (29), el texto "Tiempo" del KDS (21) y `tableDisplayName` (43).
4. `1555` (el objetivo de claude) sigue `en-curso` hasta terminar el hilo.

**Procesos en segundo plano míos:** ninguno.

**Carpetas sobrantes mías, sin borrar, en `C:\Users\jcgm1\Projects\`:**
- de hoy: `resto-build-espacios-2b323fc`, `resto-build-solape-62d9d46` y `resto-build-terminal-07d84dd`, con sus `resto-logs-*`;
- anteriores: `resto-build-tarjetas-d448572`, `resto-build-mesas-7752c00` y muchas `resto-build-*` y `resto-logs-*` más antiguas.
- Además, el scratchpad viejo `C:\Users\jcgm1\AppData\Local\Temp\claude\s\209816852292\scratchpad`.

## Archivos

- **Worktree de agy:** `C:\Users\jcgm1\Projects\resto-integracion`, rama `feat/restaurar-como-estaba`, con la punta en `07d84dd`.
- **Rama de origen:** `origin/feat/roles-y-monitor` (`a18aa29`). Para la entrega 4: `f9b0d60` (KDS) y `bf43f75` (caja y permiso).
- **Handoffs de hoy, todavía abiertos:**
  - `1555-claude-a-planner` (P1 a P6);
  - `1613-claude-a-planner` (objetivo de la terminal);
  - `1630-claude-a-planner` (objetivo del solape);
  - `2050-planner-a-claude` (solape);
  - `2110-planner-a-claude` (terminal);
  - `1658-claude-a-planner` (decisión A de la entrega 4, `en-curso`).
- **Cerrados hoy:** `2125`, `1840`, `1910`, `1930`, `1940`, `1955`, `2010`, `2025`, `2040` y `2055`.
- **En `brain/`:**
  - `Referencias/2026-12-07-restaurar-como-estaba.md` (plan general);
  - `Referencias/2026-12-07-diferencias-visuales-roles-y-monitor.md` (informe U5);
  - `Referencias/2026-12-07-prototipo-solape-espacios.cjs`;
  - `Decisiones/2026-12-07-restaurar-como-estaba.md`;
  - `Decisiones/2026-11-30-matriz-roles-integracion.md` (claude ya añadió `/mesas/gestion` y `/mesas/espacios`);
  - `Verificaciones/2026-12-07-1525-verificacion.md`;
  - `Estado/STATE.md` (al día, 21:25).
- **Capturas de agy:** `C:\Users\jcgm1\.gemini\antigravity-cli\brain\57b07697-7413-4d5b-80b7-949760c8dd86\scratch\`.
