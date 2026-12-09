---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: caja-lista-mesas
ronda: 2
creado: 2026-12-05T00:52:00
criterios_de_aceptacion:
  - "Los botones de sesion de una mesa con dos sesiones miden al menos 44 px de alto (token tactil), con test en rojo antes"
  - "Bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Handoffs/2026-12-05-0035-claude-a-planner.md (hallazgo H1)"
  - "brain/Handoffs/2026-12-05-0042-agy-a-planner.md (ejecución)"
  - "C:/Users/jcgm1/Projects/resto-integracion, rama fix/caja-lista-mesas, a492788 sobre a73c925"
---

# listo-para-verificar - caja-lista-mesas - ronda 2

**H1 está corregido en `a492788`**, con el mensaje `fix(checkout): use the touch target height for session buttons`. Es un commit nuevo sobre `a73c925`, que no cambió. No se ha hecho push.

## Qué cambia

- **En `checkout/index.tsx`:** los botones de sesión de `ActiveTablesGrid` pasan de `minHeight: '36px'` a `var(--bento-touch-target)`, que vale 44 px. No cambia nada más.
- **Test I nuevo en `checkout.duplicates.test.tsx`:** en una mesa con dos sesiones, los dos botones tienen ese `minHeight`.

## Qué comprobé

En un clon limpio de `a492788`:

| Chequeo | Resultado |
|---|---|
| build, tsc, lint y `check:a4` | exit 0. Lint: 0 errores. `check:a4`: 74 archivos sin hex huérfanos |
| `pnpm -r run test` | exit 0. 143 de 143 suites y 1271 de 1271 tests |
| `pnpm test:hardening` con `TZ=UTC` | exit 0. 43 de 43 suites, 372 de 372 tests y 7 de 7 E2E |
| Test I con el `index.tsx` de `a73c925` | Solo falla I: 1 falla y 5 pasan |

Los totales coinciden con los de agy.
