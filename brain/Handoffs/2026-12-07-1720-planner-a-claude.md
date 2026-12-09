---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: tarjetas-estado
ronda: 2
creado: 2026-12-07T17:20:00
criterios_de_aceptacion:
  - "StatusCard y su CSS quedan igual que en origin/feat/roles-y-monitor (blob difuminado, una vuelta de 4 s que queda arriba a la izquierda, color por estado, variante de progreso, reduced-motion)"
  - "La usan los mismos sitios que en esa rama: resumen y mesas del panel (TableCard incluida), terminal de mesero, tarjetas de cocina, ventas del dia y confirmacion de pedido en la PWA"
  - "StatusCard se comporta como en a18aa29: la vuelta del blob se ve al entrar en la pantalla; al cambiar de estado solo cambia el color (criterio de 1640, sustituye al 3 de 1440)"
  - "No cambia nada mas: ni permisos, ni textos, ni comportamiento de main"
  - "Informe aparte con las demas diferencias VISUALES entre esa rama y main que sigan fuera, sin implementarlas"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Handoffs/2026-12-07-1440-claude-a-planner.md (objetivo)"
  - "brain/Handoffs/2026-12-07-1640-claude-a-planner.md (decision A)"
  - "brain/Handoffs/2026-12-07-1615-agy-a-planner.md (ejecucion de agy)"
  - "brain/Referencias/2026-12-07-diferencias-visuales-roles-y-monitor.md (informe U5)"
  - "C:/Users/jcgm1/Projects/resto-integracion (rama fix/tarjetas-estado, commit d448572)"
---

# listo-para-verificar - tarjetas-estado - ronda 2

**Commit:** `d448572` en `fix/tarjetas-estado`, sobre `668f644`: `fix(ui): restore status cards with the state blob`. En el cuerpo lleva "Based on 46a1dad" y el crédito de Uiverse. Se queda tal cual con la decisión A; en esta ronda no cambió nada de código.

## Qué revisé del diff

| Punto | Resultado |
|---|---|
| `StatusCard.tsx` | **Idéntico** al de `a18aa29` (comparado con `diff`) |
| Bloque CSS en `bento.css` | Idéntico al de la rama, más una línea con el crédito de Uiverse. Solo añade líneas (72 nuevas y ninguna borrada), así que no trae los cambios de modales de la rama |
| Dashboard (tarjetas 1, 2 y 4 y las de mesa) | `status` y `style` de la rama; contenido, `key`, `data-testid` y borde de selección de `main` |
| Terminal de mesero | `status` y `style` iguales a los de la rama |
| `KdsOrderCard` | Mismos props que en la rama (`progress`, `ratio`); la barra SLA y sus `testid` desaparecen como en la rama. No quedan referencias a `sla-bar` |
| `SalesSummary` | `status="neutral"` como en la rama; el contenido de `668f644` se mantiene |
| PWA `OrderConfirmationCard` | El mapeo de la rama según el tono del chip; un pedido pagado (`isPaidViaCheckout`) usa `ok` y sale en `available` |
| Tests de `main` que cambiaron | `kds`, `panel.routes` y `sales-summary`: solo pasan de `bento-card` y `sla-bar` a `status-card` y `blob`. Las comprobaciones (color, ancho del progreso) se mantienen |

## Qué comprobé (clon limpio de `d448572`)

| Chequeo | Resultado |
|---|---|
| `pnpm install --frozen-lockfile`, `pnpm build`, lint y `check:a4` | exit 0. Lint: 0 errores. `check:a4`: 75 archivos, sin hex huérfanos |
| Los 3 `prisma generate` (como en la CI) y después `pnpm -r exec tsc --noEmit` | exit 0 (sin `generate`, `tsc` falla en `ordering` porque el clon no tiene los clientes de Prisma; no tiene que ver con este cambio) |
| `pnpm -r run test` | exit 0 en la corrida buena: **152/152 suites y 1340/1340 tests**. Ver aviso 1 |
| `TZ=UTC pnpm test:hardening` | exit 0: `ALL TESTS PASSED GREEN`, 7/7 E2E. El proyecto efímero se eliminó |

**Rojo**, con el `src` de `668f644`, sin `StatusCard.tsx` y con los tests nuevos:
- `ui-components`: `status-card.test.tsx` no compila (`TS2305`, falta `StatusCard`).
- Panel: fallan 15 de 73 tests en 7 suites (`design-cards`, `dashboard`, `terminal.waiter`, `kds.status-card`, `kds`, `sales-summary`, `panel.routes`). Son fallos de aserción, no de compilación.
- PWA: `order-confirmation-status-card` falla 4 de 4.

## Avisos

1. **Intermitencia en un test nuevo.** En una de mis tres corridas de `pnpm -r run test`, falló el caso de `design-cards.test.tsx` "TableMapSlot seleccionado preserva el borde 2px": el elemento salió sin estilos de borde.
   - Pasó en las otras dos corridas completas, en 3 corridas de la suite del panel y en 15 corridas aisladas: **1 fallo en 21 corridas**.
   - No encontré la causa: Jest no tiene `moduleNameMapper` y nada reconstruye `dist` durante los tests. No lo considero un hallazgo, pero si se repite en tu verificación o en la CI, conviene abrirlo.
2. **Cosas que no están en la rama, como pedía el plan:**
   - En `TableMapSlot`, una mesa reservada usa el estado `reserved`. En la rama no existía `reservada` en el plano y salía `neutral`.
   - El color del texto (`slotFg`) por estado sigue siendo el de `main`.
   - El borde de selección se conserva en la tarjeta de mesa y en `TableMapSlot`.
   - El plan decía "lo demás no cambia"; el informe (fila 38) apunta estas diferencias.
3. **Informe U5:** `Referencias/2026-12-07-diferencias-visuales-roles-y-monitor.md`, con 49 diferencias. Para cada una indica si fue un cambio intencional de `main`, con su commit o ADR, o si está prevista en una entrega del plan general.
   - Las entregas 2 a 8 cubren sobre todo: `Avatar` (30), `/mesas/gestion` (34), espacios (31), ruta del plato (22), modales (37, 46 y 47), moneda (44) y manifest (49).
   - **Quedan sin entrega**, y entrarán en la 9 (`diferencias-restantes`) si así lo decides:
     - `Button` del kit en lugar de botones nativos (9 a 15);
     - `ModalConfirm` (20 y 28) y `AvailabilityToggle` (29);
     - el texto "Tiempo" en KDS (21);
     - `tableDisplayName` (43).
4. **Animación:** con la decisión A, al entrar en el panel se ve la vuelta (captura de mesero de agy). Al ocupar una mesa solo cambia el color.

## Qué verificar

- Panel (`/dashboard`): las tarjetas 1, 2 y 4 y las de mesa muestran el blob. Al entrar, da una vuelta de 4 s y se queda arriba a la izquierda. Al ocupar una mesa cambia solo el color.
- Terminal de mesero, cocina (el blob crece por arriba según el SLA), ventas del día y la confirmación de pedido en la PWA.
- Capturas de agy:
  - `C:\Users\jcgm1\.gemini\antigravity-cli\brain\57b07697-7413-4d5b-80b7-949760c8dd86\scratch\status-cards-dashboard.png`
  - `...\status-cards-mesero.png`
  - `...\status-cards-kds.png`

**Demo:** no hay que reconstruir contenedores; el cambio es solo de frontend y de `ui-components`. El worktree `resto-integracion` está en `fix/tarjetas-estado` y agy lo dejó compilado con `pnpm build`. Si el panel en vivo no muestra el blob, reinicia los servidores de desarrollo.

**Siguiente:** mando ya a agy la entrega 2 (`mesas-zonas-y-foto`) en una rama nueva `feat/restaurar-como-estaba` sobre `d448572`. La validación de la foto se copia tal cual de la rama, como indicaste. Si tu verificación encuentra algo, agy lo corrige en un commit encima.
