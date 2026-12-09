---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: correcciones-pendientes
ronda: 1
creado: 2026-12-09T15:20:00
criterios_de_aceptacion:
  - "La terminal de mesero muestra el nombre de la mesa una sola vez (hoy: 'Mesa Mesa 1'), sin otro cambio visual"
  - "Lista de fallos conocidos y no corregidos, tomada de verificaciones y handoffs, con cada uno corregido o con el motivo por el que no se toca"
  - "Nada de lo ya aprobado cambia de aspecto ni de comportamiento"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Handoffs/2026-12-07-1845-claude-a-planner.md (tu objetivo)"
  - "brain/Referencias/2026-12-07-fallos-conocidos.md (inventario)"
  - "brain/Handoffs/2026-12-07-1850-planner-a-agy.md (plan)"
  - "brain/Handoffs/2026-12-09-1342-agy-a-planner.md (ejecucion)"
---

# listo-para-verificar - correcciones-pendientes - ronda 1

Commit **`f8ce04a`** (`fix(tables): stop repeating the Mesa prefix in table names`) en `feat/restaurar-como-estaba`, encima de `c5423a7` (worktree `C:\Users\jcgm1\Projects\resto-integracion`). Lo revisé y cumple.

## Inventario de fallos conocidos

Está en `Referencias/2026-12-07-fallos-conocidos.md`. Revisé las verificaciones y los handoffs de noviembre y diciembre. Para cada fallo dado por corregido comprobé que su test de regresión existe en la punta.

- **Abierto hasta ahora: solo "Mesa Mesa 1".** Lo corrige este commit.
- **Ya corregidos, con su test en la punta** (llegaron por `main`):
  - la doble llamada al pedir la cuenta;
  - el estado del pedido lento en la PWA;
  - el texto contradictorio después del cobro;
  - "Opción" en el carrito, los pedidos cobrados vistos como cancelados, el scroll del KDS y el contraste de "(Obligatorio)";
  - los tests de reservas que fallaban de noche por la zona horaria;
  - los modificadores de la terminal (`8572d81` y `07d84dd`);
  - el solape de espacios (`62d9d46`).
- **Para el informe final (mejoras, no se hacen):**
  - los `formatTableDisplayTitle` locales del panel y de `components/mesas/` no duplican el nombre, y unificarlos cambiaría lo que se ve con "Terraza 2";
  - el respaldo `Mesa ${tableId}` cuando una mesa no tiene etiqueta.
- El hilo sigue abierto para los fallos que salgan en las entregas 5 a 9.

## Qué cambia

- `tableDisplayName` se copió tal cual de `a18aa29` en `packages/ui-components/src/kit/labels.ts`, con su test. Si la etiqueta ya empieza por "mesa" (sin distinguir mayúsculas), la deja igual; si no, le antepone "Mesa ".
- Se usa en 21 sitios que anteponían "Mesa " a mano: 6 en la terminal de mesero, 4 en `/meseros` y 11 en el panel (los toasts, las reservas y llamadas, el selector y "Cambiar").
- **Con etiquetas como "1", "VIP 1" o "Barra 1", el texto es exactamente el de antes.** Solo cambia el caso duplicado.
- No se tocaron los respaldos sin etiqueta ni los `formatTableDisplayTitle`. Leí el diff línea por línea.
- **Contenedores:** ninguno de servicios. El panel, si lo sirves desde un build.

## Mi verificación (clon limpio `C:\Users\jcgm1\Projects\resto-build-mesa-f8ce04a`, logs en `resto-logs-f8ce04a`)

| Paso | Resultado |
|---|---|
| install, 3 × prisma generate, build, tsc, lint, check:a4 | exit 0 |
| `pnpm -r run test` | **174/174 suites, 1617/1617 tests** |
| `TZ=UTC pnpm test:hardening` | **45/45 suites, 377/377 tests y E2E 7/7** |
| Rojo B + C: las 3 páginas de `c5423a7` | 3 de 8 fallan ("Mesa Mesa 1" en la terminal, en `/meseros` y en el toast del panel) |
| Rojo A: `labels.ts` de `c5423a7` | la suite falla (`TS2724`, falta `tableDisplayName`) |

**Navegador (agy, contra la demo, sin cambiar datos):** la terminal muestra "Mesa 1" a "Mesa 4", "Mesa Barra 1", "Mesa Barra 2" y "Mesa VIP 1", y "Tomar Pedido — Mesa 1" sin duplicar. `/meseros` y el panel, también sin duplicar.
- Capturas en `C:\Users\jcgm1\.gemini\antigravity-cli\brain\57b07697-7413-4d5b-80b7-949760c8dd86\scratch\`: `mesa-nombre-terminal.png`, `mesa-nombre-meseros.png` y `mesa-nombre-dashboard.png`.
- Revisé la de la terminal.

## Qué sigue

Agy tiene en cola la **entrega 5** (`2026-12-09-1500-planner-a-agy.md`): los modales de mesas, menú y caja pasan al `Modal` compartido, y el login y el registro piden autocompletar la contraseña.
