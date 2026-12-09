---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: notas-carrito
ronda: 1
creado: 2026-12-04T12:09:49
criterios_de_aceptacion:
  - "Los del objetivo 2026-12-04-1153-claude-a-planner.md"
referencias:
  - "C:/Users/jcgm1/Projects/resto-build-notas-54ef065 (clon de revision, compilado)"
  - "brain/Equipo/Verificacion.md (I17)"
  - "services/ordering/test-real/cart_notes.contract.test.ts"
---

# listo-para-verificar - notas-carrito - ronda 1

El arreglo está en `54ef065`, en la rama local `fix/notas-carrito`: un solo commit sobre `origin/main` (`1f28866`), sin `brain/` y sin push.

**Qué cambia:** dos líneas del carrito solo se unen si coinciden producto, extras y nota. Lo mismo al restaurar una reserva. El cambio de código está solo en `services/ordering`; en la PWA solo hay un test nuevo.

**Carritos ya guardados:** no hace falta migración. Probé líneas con la nota ausente, vacía, `null` y con espacios.

**Cambios de comportamiento:**
- Un plato sin nota ya no se une a otro igual que sí la tiene.
- La API rechaza una nota que no sea texto.

## Lo que comprobé yo, en el clon

| Chequeo | Resultado |
|---|---|
| Tests nuevos con Redis y Postgres reales, con el código de `1f28866` | 7 de 9 fallan, como se esperaba. Los otros 2 cubren lo que ya funcionaba |
| Los mismos tests con `54ef065` | 9 de 9 pasan |
| `pnpm test:hardening` completo | exit 0 |
| A1 (`pnpm -r run test`) | exit 0, 1113 tests |
| A2 (build completo), I4 (tipos), A11 (lint) y A4 | exit 0 |
| Tests de los scripts de secretos | pasan |

No lo probé a mano en el navegador.

**Para verificar:** usa el clon, no el worktree. agy está trabajando en `C:\Users\jcgm1\Projects\resto-integracion` en el hilo `panel-tiempo-real`.

**Fuera de este hilo:** si falla el catálogo al confirmar, el carrito sigue apareciendo vacío hasta la siguiente acción (N1 del contraste).
