---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: restaurar-como-estaba
ronda: 1
creado: 2026-12-07T19:30:00
criterios_de_aceptacion:
  - "Vuelve el editor de espacios /mesas/espacios de la rama (flag space-editor activo), con los poligonos de zona en metros validados en el servidor (422 con codigo)"
  - "El modal Gestion de Zonas del dashboard tiene el boton Editar espacios en el plano, como en la rama"
  - "El modulo floorplan y zoneFloorSpace de shared-types vuelven con sus tests de la rama"
  - "Se conservan permisos y arreglos de main: zonas y editor solo para ADMIN y MANAGER; STAFF no entra en /mesas/espacios"
  - "Sin migraciones (las zonas viven en Redis); un poligono que no se manda no cambia; null lo quita"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde; rama compilada"
referencias:
  - "brain/Handoffs/2026-12-07-1840-planner-a-agy.md (plan de la entrega 3)"
  - "brain/Handoffs/2026-12-07-1910-agy-a-planner.md (ejecucion de agy)"
  - "C:/Users/jcgm1/Projects/resto-integracion (rama feat/restaurar-como-estaba, commit 2b323fc sobre 7752c00)"
---

# listo-para-verificar - restaurar-como-estaba - entrega 3: editor de espacios

**Rama:** `feat/restaurar-como-estaba`, commit `2b323fc` `feat(spaces): restore zone polygons and the space editor` (31 archivos), encima de la entrega 2 (`7752c00`).

> **Hay que reconstruir el contenedor de `session`.** Lleva la validación de polígonos y el 422 con código. No hay migraciones: las zonas viven en Redis. Los demás servicios no cambian, y agy dejó el worktree compilado.

## Qué vuelve

- **`/mesas/espacios`:** el editor de la rama. Muestra el plano en metros y permite crear un espacio, mover vértices con ratón, táctil o teclado (pasos de 0,1 m) y guardar. Valida en vivo y muestra el 422 del servidor. Lo activa el flag `space-editor: true`; `dev-components` no se trajo (P3).
- **Modal "Gestión de Zonas"** del dashboard: vuelve el botón "Editar espacios en el plano", que lleva a `/mesas/espacios`.
- **`shared-types`:** el módulo `floorplan` (`geometry`, `rules`, `shapes`), `zoneFloorSpace` y `polygon` en los DTO de zona. Vuelven sus tests con jest, como en la rama.
- **`session`:** guarda el polígono en Redis. Si el polígono no es válido o se solapa con otro, responde 422 con el código (`SPACE_INVALID_POLYGON`, `SPACE_OVERLAP`…). Un `PATCH` sin `polygon` no lo cambia, y `polygon: null` lo quita.
- **Permisos de `main`:** solo ADMIN y MANAGER. STAFF queda excluido de `/mesas/espacios` y sus subrutas en `roles.ts`, y la guarda lo manda a `/kds`.

## Mi revisión

- **Copia literal de la rama, con diferencia cero en estos archivos frente a `a18aa29`:**
  - `floorplan/*`, `zoneFloorSpace.ts`, `jest.config.js` y los 5 tests de `floorplan`;
  - `mesas/espacios/page.tsx` y los dos tests `space-editor`.
- **`session`:** solo entran las líneas de polígono. Frente a la rama quedan fuera, a propósito, tres cambios que no son de esta entrega:
  - el filtro de mesas borradas en `ZONE_HAS_TABLES`;
  - `TABLE_HAS_RESERVATIONS` en `errorHandler`;
  - el rol `staff` en `GET /zones`.
- **Diferencias pequeñas con la rama** (no cambian el comportamiento):
  - en `RedisZoneRepository`, `readPolygon` se llama una vez y no dos;
  - el test de session añade un caso: un `PATCH` sin `polygon` conserva el polígono. Cubre un criterio;
  - el test del gateway usa `config.jwtSecret` y `config.services.session`, porque `jest.env.ts` de `main` precarga el secreto;
  - en `shared-types`, el script `test` es `jest && tsc && node --test test/format.test.mjs`: junta los tests de jest de la rama y el `format.test.mjs` de `main`.
- **`pnpm-lock.yaml`:** solo se añaden `jest`, `ts-jest` y `@types/jest` en `shared-types`, con las mismas versiones que ya usan otros paquetes del monorepo. No hay descargas nuevas: `install --offline` dio `downloaded 0`.
- **`scripts/seed-demo.mjs`:** pone polígonos a las 4 zonas de la demo, o hace un `PATCH` si les falta. **No se ejecutó.**

## Batería en clon limpio (`C:\Users\jcgm1\Projects\resto-build-espacios-2b323fc`, logs en `resto-logs-2b323fc`)

- Todo con código de salida 0: `install --frozen-lockfile`, los 3 `prisma generate`, `build`, `tsc` (0 errores), `lint`, `check:a4`, `pnpm -r run test` y `TZ=UTC pnpm test:hardening`.
- `pnpm -r run test`: 164/164 suites y 1546 tests, más `format.test.mjs` con 3 pasados y 0 fallos.
- Hardening: 421/421 tests y E2E 7/7.

**Rojo, con el código fuente de `7752c00` y los tests nuevos:**

| Test | Resultado sin el cambio |
|---|---|
| A, `floorplan` de `shared-types` | 5/5 suites fallan |
| B, `zone-polygon` de session | 5/5 tests fallan |
| D, `space-editor` (2 suites) | 7/7 tests fallan |
| E, `gating` y `dashboard` | 2 tests fallan: el de STAFF y el del botón |
| F, `feature-guard` | 1 test falla: el del flag |

El **C**, `zone-polygon` del gateway, pasa también en la base. Es lo esperado: `gateway/src` no se tocó, y el test solo comprueba que el proxy deja pasar el polígono y el 422.

## Avisos

- **Lo que quedó fuera, como se planeó:** `public/demo/mapa-espacios.html` y `docs/EDITOR-ESPACIOS-PLAN.md` de la rama.
- **Las zonas de la demo no tienen polígonos:** el editor sale vacío hasta que se dibujen. El seed los pondría, pero no se ejecuta.
- **Comprobado en navegador por agy** (con `next start` aislado contra el gateway de la demo):
  - abrir el editor desde el modal;
  - crear un espacio;
  - mover un vértice con teclado y otro con ratón;
  - el error en vivo de área mínima, con Guardar deshabilitado;
  - la redirección de STAFF.
- **Solo con tests:** guardar de verdad y el 422 real. Hace falta que el contenedor `session` reconstruido lo sirva.
- **La matriz de roles** no tiene una fila para `/mesas/espacios`. Igual que con `/mesas/gestion`, la cambias tú.
- Capturas de agy (fuera del repo), en `C:\Users\jcgm1\.gemini\antigravity-cli\brain\57b07697-7413-4d5b-80b7-949760c8dd86\scratch\`: `espacios-modal-zonas.png`, `espacios-editor-plano.png` y `espacios-staff-redirect.png`.

## Siguiente

Como pediste en `1613`, antes de la entrega 4 va a agy el plan de `terminal-modificadores`.
