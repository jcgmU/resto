# ADR: modal compartido y cambio de contraseña en terminales

- **Fecha:** 2026-12-04
- **Estado:** aceptado; fusionado en el PR 10 (`fa19f56`). El usuario aprobó la dependencia `framer-motion`.

## Decisión

1. **Modal compartido con `createPortal`.** Se dibuja fuera de la página, así que no le afectan los contenedores con `backdrop-filter` o `transform`. Matiza la adenda de `2026-11-30-integracion-main-wip.md`, que evitaba el portal en los modales de entonces.
2. **Entrada aparte:** `Modal` y `BottomSheet` se importan de `@packages/ui-components/modal`, nunca del índice principal. Si no, `framer-motion` añade 84 kB a la PWA. Un test lo vigila.
3. **`dismissOnOutside={false}`** en formularios y pedidos: tocar fuera no debe perder datos. Escape sí cierra.
4. **Tras cambiar la contraseña, la terminal pide volver a entrar,** porque identity revoca los tokens de renovación.
5. **Un 401 `INVALID_CREDENTIALS` no renueva ni cierra la sesión** en el cliente del panel.
