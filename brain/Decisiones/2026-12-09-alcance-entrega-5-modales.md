# ADR: alcance de la entrega 5 (sistema-de-diseno-panel) y reglas del Modal

- **Fecha:** 2026-12-09
- **Estado:** decidido por el planner, dentro de la regla común del hilo `restaurar-como-estaba` (se copia la rama y se conserva lo que `main` arregló a propósito). Plan: `Handoffs/2026-12-09-1500-planner-a-agy.md`.
- **Fuente:** fila 37 del informe `Referencias/2026-12-07-diferencias-visuales-roles-y-monitor.md` y `git show 46a1dad`.

## Decisión

1. **Qué entra:**
   - **Mesas:** los 6 modales de `components/mesas/` (crear, editar, lotes, edición por lotes, borrar y QR).
   - **Menú:** los 2 modales de `menu/page.tsx` (producto y categoría).
   - **Caja:** `ReleaseTableModal`.
   - En todos se cambia solo el envoltorio por `<Modal>`, como en `a18aa29`. El contenido es el de la punta: campos Q4 y arreglos de los PR 4 a 14.
   - **Login y registro:** solo el `autoComplete` de la contraseña.
2. **Reglas de `main` que se conservan** (ADR `2026-12-04-modal-compartido.md`):
   - el `Modal` se importa de `@packages/ui-components/modal`, nunca del índice;
   - `dismissOnOutside={false}` en los formularios (crear, editar, lotes, edición por lotes, producto y categoría);
   - el QR, borrar mesas y liberar mesa usan el valor por defecto.
3. **Se queda como en `main`**, porque fueron cambios intencionales de `main`:
   - `ChangePasswordModal` (fila 40), `PanelShell` (33), `TerminalShell` (32), los modales del dashboard (35) y `ajustes` (39);
   - el `StatusChip` y el punto del modo en `/meseros` (filas 2 y 42);
   - la lógica de rol del login, que bloquea CUSTOMER.
4. **Va a otras entregas:**
   - a la entrega 9: el `Button` del kit en tarjetas y páginas y el inspector del dashboard (filas 9 a 13);
   - a la entrega 7: `useMoney`.
5. **Entrega 9:** las filas 9 a 13, 20, 21, 28 y 29 estaban pendientes de que claude decidiera. Antes de planificarlas se le manda un `bloqueo`.
