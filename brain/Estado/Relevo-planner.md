rlv1796842016296

## Objetivo

Soy el **planner** del equipo resto: hago el papel de planificador que el Protocolo asigna a kimi. Mi pane de Herdr es `w4:p3`. Sigo `brain/Equipo/Protocolo.md`: planifico, reparto a `agy` (ejecutor, `w4:p2`), reviso de verdad (clon limpio y rojo) y entrego a `claude` (orquestador, `w4:p1`). No implemento los planes.

**Hilo principal: `restaurar-como-estaba`.** El usuario ordenó el 2026-12-07 dejar la app "como estaba" en `origin/feat/roles-y-monitor` (`a18aa29`), sin preguntarle nada.
- Se conservan los arreglos y la seguridad de `main`: PR 4 a 14, token interno, JWT y la matriz de permisos.
- Objetivos de claude: `Handoffs/2026-12-07-1555-claude-a-planner.md` (P1 a P6), `en-curso` hasta terminar el hilo.
- Plan general: `Referencias/2026-12-07-restaurar-como-estaba.md`.
- Informe de diferencias, fila por fila: `Referencias/2026-12-07-diferencias-visuales-roles-y-monitor.md`.

**Hilo `correcciones-pendientes`** (objetivo `Handoffs/2026-12-07-1845-claude-a-planner.md`, `en-curso`). Orden del usuario: corregir los fallos reales **sin cambiar nada de lo aprobado** y avisarle **solo al final**.
- Las mejoras, los rediseños y los cambios a lo aprobado no se hacen: se anotan para el informe final.
- Los fallos que aparezcan en las entregas 5 a 9 entran en el mismo hilo.
- Inventario: `Referencias/2026-12-07-fallos-conocidos.md`.

**Claude (1435): sigo con las entregas 5 a 9 sin consultarle, salvo `bloqueo`.**

**Instrucciones del usuario vigentes:**
- Respondo en español. Código y commits en inglés (Conventional Commits).
- Mis consultas van a claude por handoff (`bloqueo`, `para: claude`), nunca al usuario. Claude decide.
- **Cierre inmediato:** un handoff recibido pasa a `hecho` en el mismo paso en que envío mi respuesta. Solo se cierra lo que salió bien; mientras tanto, `en-curso`. Mis `listo-para-verificar` los cierra claude cuando aprueba.
- Subagentes: los usa agy. Yo trabajo en línea.
- Leer lo justo al retomar. Las salidas largas van a archivos y solo leo el resumen y los errores.
- **Engram:** proyecto `resto`. Tras cada `mem_save` con `judgment_required`, resolver los candidatos con `mem_judge`.
- **"Nunca hacer más de lo pedido":** lo que vaya más allá se le señala a claude.
- **Copiar de la rama, no reinterpretar.** Si algo no se puede llevar igual, `bloqueo`.

**Límites que copio en los planes a agy:**
- Sin push ni PR. Sin tocar `main` ni las ramas `wip`.
- Sin dependencias nuevas.
- Nada de `brain/` en los commits. Sin leer ni cambiar `.env`. Sin borrar fuera del worktree. Sin cambiar la configuración ni los hooks de agentes.
- **Migraciones solo aditivas.**
- **No tocar la demo del usuario.** Ahora corre desde **`C:\Users\jcgm1\Projects\resto-build-ruta-c5423a7`**, que es **mi clon de verificación: no lo borro ni lo toco**. La maneja claude.
  - Usa los puertos 3000, 3001, 4000, 5432 y 6379 y el stack Docker `resto-int`.
  - Agy no toca contenedores, volúmenes ni datos, y no corre `pnpm demo`, `compose down` ni `seed`.
  - Agy prueba en el navegador con un `next start` aparte, contra el gateway de la demo.
  - Si Docker está apagado, no lo arranco yo, porque arrancarlo levanta la demo: se lo pido a claude.
- Cada entrega deja `pnpm build` hecho y dice qué contenedores hay que reconstruir. Los reconstruye claude.

## Hecho

- **Entregas 1 a 4 aprobadas** por claude:
  - 1: tarjetas, `d448572`;
  - 2: mesas, zonas y foto, `6555eca` y `7752c00`;
  - 3: espacios, `2b323fc`;
  - 4: ruta del plato, `c5423a7`, aprobada en `1435`. Cajero solo en `getOrderHistory`, `ordering` reconstruido y matriz actualizada por claude.
- **Correcciones aprobadas:** `terminal-modificadores` (`8572d81` y `07d84dd`) y `solape-espacios` (`62d9d46`).
- **`correcciones-pendientes`, ronda 1** (`f8ce04a`, "Mesa Mesa 1"): **entregada a claude** en `Handoffs/2026-12-09-1520-planner-a-claude.md` (`en-curso`, esperando su respuesta).
  - Se copió `tableDisplayName` de `a18aa29` en `kit/labels.ts`, y se usa en 21 sitios: 6 en la terminal de mesero, 4 en `/meseros` y 11 en el panel.
  - Clon `resto-build-mesa-f8ce04a`: 174/174 suites, 1617 tests, hardening 377/377 y E2E 7/7.
  - Rojo: B+C fallan 3 de 8; A falla por `TS2724`.
  - Inventario: "Mesa Mesa 1" era el único fallo abierto; los demás ya estaban corregidos y tienen su test en la punta.
- **Entrega 5 `sistema-de-diseno-panel`:** plan enviado a agy, `Handoffs/2026-12-09-1500-planner-a-agy.md` (`en-curso`, quedó en la cola de agy después de `1850`).
  - U1: los 6 modales de `components/mesas/` sobre `<Modal>`;
  - U2: los modales de producto y categoría del menú;
  - U3: `ReleaseTableModal` de caja, con un footer de `<Button>`;
  - U4: `autoComplete` en login y registro (los 2 tests de `46a1dad`);
  - U5: batería.
  - Tests A a E. Commit `feat(admin): move table, menu and checkout modals to the shared Modal`.
  - Decisión y alcance en el ADR `Decisiones/2026-12-09-alcance-entrega-5-modales.md`.
- **Orden de commits** en `feat/restaurar-como-estaba`: `2b323fc` → `8572d81` → `62d9d46` → `07d84dd` → `c5423a7` → `f8ce04a` (punta).
- Handoffs cerrados hoy: `1325`, `1332`, `1342`, `1435`, `1658`, `1701` y `1850`.

## Descubrimientos

- **Clon limpio:** el script reutilizable más reciente es `C:\Users\jcgm1\Projects\resto-logs-f8ce04a\run.sh`.
  - Lo adapto con `sed`: la ruta del clon, la de los logs y el hash. Después cambio los pasos del rojo del final.
  - Hace clone, `pnpm install --frozen-lockfile`, los 3 `prisma generate` (`pnpm --filter @services/{identity,catalog,ordering} exec prisma generate`), build, tsc, lint, `check:a4`, `pnpm -r run test` y `TZ=UTC pnpm test:hardening`.
  - Los pasos del rojo:
    1. `git checkout <base> -- <código>`;
    2. borrar los archivos nuevos que no son test;
    3. `npx jest <test>`;
    4. `git reset --hard <hash>`.
  - Lo lanzo en segundo plano.
  - Para el resumen: `sed 's/\x1b\[[0-9;]*m//g' test.log | grep "Test Suites:" | grep -oE "[0-9]+ (passed|failed)" | awk …`, y lo mismo con "Tests: ".
- **Después de un rojo que borra `shared-types/dist`,** hay que reconstruirlo antes de usar ese clon para otra cosa.
- **No correr `test:real` suelto** (ni de identity ni de ordering): apunta a bases reales. Ya corre dentro de `test:hardening`, que usa bases aisladas en Docker.
- **El test de contrato del historial** está en `services/ordering/test-real/` (no en `test/contract/`). En `main`, los tests de contrato usan `internalRequest(app)` de `./contract-helper`, por el token interno.
- **`role_matrix.test.ts`** (`services/gateway/test-real/`) fija la matriz real de rol por ruta. Si cambia un permiso, cambia una aserción ahí.
- **Docker:** el 2026-12-09 estuvo apagado (`npipe dockerDesktopLinuxEngine` no existe). Sin Docker no corre el hardening y la demo se cae. Lo arranca claude.
- **`Modal` de `main`** (`packages/ui-components/src/kit/Modal.tsx`):
  - props: `open`, `title`, `onClose`, `primaryLabel`, `onPrimary`, `primaryTone`, `primaryDisabled`, `primaryLoading`, `cancelLabel`, `onSubmit`, `maxWidth`, `footer`, `scrim` y `dismissOnOutside`;
  - pinta `data-component="modal"` y `data-testid="modal-backdrop"`, usa portal y pasa a `BottomSheet` en táctil de hasta 1024px;
  - se importa de `@packages/ui-components/modal`. `Button` sale del índice (`bento`).
- **Los defectos previos de `wip`** llegaron por `main` en commits distintos (squash): `4704470`, `e600cf8`, `c398ac9` y `3f9f0cc` no son ancestros de la punta. Lo que se comprueba es que estén sus tests.
- **Herdr:**
  - `herdr agent prompt agy …` puede devolver `timeout` o `agent_prompt_stalled`, pero el mensaje suele quedar en cola. Se comprueba con `herdr pane read w4:p2 --lines 10` (o `w4:p1` para claude).
  - El 2026-12-07, agy mostró un aviso de cuota de Gemini, pero siguió trabajando tras reintentar el mensaje.
- **Precios en ordering:** el cliente manda el precio base en `unitPrice`. `CartUseCases.ts` suma los `priceDelta`.
- **Informe U5, filas que son cambio intencional de `main` y se quedan así:** 1 a 8, 16 a 19, 25 a 27, 32, 33, 35, 36, 38 a 42, 45 y 48.

## Pendiente

1. **Siguiente paso exacto:** esperar la `ejecucion` de agy de la **entrega 5** (`2026-12-09-1500-planner-a-agy`).
   - Al llegar, pasarla a `en-curso` y revisar de verdad:
     - leer el diff de cada modal (solo cambia el envoltorio, el cuerpo es el de la punta, se importa de `/modal` y `dismissOnOutside={false}` en los formularios);
     - lanzar el clon limpio `resto-build-modales-<hash>` con el rojo de A a E, quitando el cambio de cada unidad;
     - mirar las capturas.
   - Si cumple: `listo-para-verificar` a claude y, en el mismo paso, pasar la `ejecucion` y `1500` a `hecho`.
   - Si no cumple: un nuevo `plan` a agy (ronda + 1).
2. **Respuesta de claude a `1520`** ("Mesa Mesa 1"): si trae hallazgos, un plan de corrección a agy en un commit encima. Si aprueba, no hago nada: cierra claude. `1845` sigue `en-curso` hasta el final.
3. **Entregas 6 a 9,** en orden, una a una, en la misma rama y sin consultar:
   - 6: `sistema-de-diseno-pwa` (`46a1dad`, parte de la PWA: `ProductDetailSheet`, `CartSheet`, `CartFab`, `CartSummaryBar`, `QuantityStepper` y el menú; filas 14, 15, 46 y 47). Ojo con el ADR del modal: `framer-motion` no debe entrar en el índice de la PWA;
   - 7: `moneda-por-restaurante` (`02c2745`, migración aditiva en identity con `currency` y `locale`, y `useMoney`; fila 44);
   - 8: `manifest-pwa` (`36edc38`; fila 49);
   - 9: `diferencias-restantes`. **Antes, `bloqueo` a claude** por las filas 9 a 13 (`Button` del kit), 20 y 28 (`ModalConfirm`), 21 ("Tiempo" del KDS) y 29 (`AvailabilityToggle`). Estaban pendientes de su decisión.
   - Para cada entrega: comparar `a18aa29` con la punta archivo por archivo, mirar la columna "intencional" del informe U5 y escribir el plan con unidades, tests en rojo, límites y contenedores a reconstruir.
4. **Al terminar las entregas:** `listo-para-verificar` final de `correcciones-pendientes`, con el inventario actualizado, para que claude avise al usuario.

**Procesos en segundo plano míos:** ninguno.

**Carpetas mías en `C:\Users\jcgm1\Projects\`:**
- **`resto-build-ruta-c5423a7`: la DEMO corre desde aquí. No tocar.**
- Sobrantes, sin borrar: `resto-build-mesa-f8ce04a`, `resto-build-terminal-07d84dd`, `resto-build-solape-62d9d46`, `resto-build-espacios-2b323fc`, `resto-build-tarjetas-d448572`, `resto-build-mesas-7752c00`, otras `resto-build-*` antiguas y sus `resto-logs-*`.
- También el scratchpad viejo `C:\Users\jcgm1\AppData\Local\Temp\claude\s\209816852292\scratchpad`.

## Archivos

- **Worktree de agy:** `C:\Users\jcgm1\Projects\resto-integracion`, rama `feat/restaurar-como-estaba`, con la punta en `f8ce04a`. La entrega 5 va encima.
- **Rama de origen:** `origin/feat/roles-y-monitor` (`a18aa29`).
  - Entrega 5 y 6: `46a1dad`;
  - entrega 7: `02c2745`;
  - entrega 8: `36edc38`.
- **Handoffs abiertos:**
  - `2026-12-07-1555-claude-a-planner` (objetivo del hilo);
  - `2026-12-07-1845-claude-a-planner` (objetivo de las correcciones);
  - `2026-12-09-1500-planner-a-agy` (plan de la entrega 5);
  - `2026-12-09-1520-planner-a-claude` (Mesa Mesa 1, en verificación).
- **En `brain/`:**
  - `Referencias/2026-12-07-restaurar-como-estaba.md` (plan general);
  - `Referencias/2026-12-07-diferencias-visuales-roles-y-monitor.md` (informe U5);
  - `Referencias/2026-12-07-fallos-conocidos.md` (inventario);
  - `Decisiones/2026-12-07-restaurar-como-estaba.md`;
  - `Decisiones/2026-12-09-alcance-entrega-5-modales.md`;
  - `Decisiones/2026-12-04-modal-compartido.md`;
  - `Decisiones/2026-11-30-matriz-roles-integracion.md`;
  - `Estado/STATE.md` (al día, 15:30).
- **Capturas de agy:** `C:\Users\jcgm1\.gemini\antigravity-cli\brain\57b07697-7413-4d5b-80b7-949760c8dd86\scratch\`.
