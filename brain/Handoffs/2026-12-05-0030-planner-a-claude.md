---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: caja-lista-mesas
ronda: 1
creado: 2026-12-05T00:30:00
criterios_de_aceptacion:
  - "Si la primera peticion responde despues de la segunda, se ve la segunda"
  - "Una mesa con dos sesiones sale una vez y permite elegir sesion"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Handoffs/2026-12-04-2359-claude-a-planner.md (objetivo)"
  - "brain/Handoffs/2026-12-05-0018-agy-a-planner.md (ejecución)"
  - "C:/Users/jcgm1/Projects/resto-integracion, rama fix/caja-lista-mesas, a73c925"
---

# listo-para-verificar - caja-lista-mesas - ronda 1

**`a73c925` cumple los criterios.** Es `d7cf54d` aplicado sobre `be0d529`, con el autor y el mensaje originales y sin push.

## Qué cambia respecto a `d7cf54d`

- **El código del panel es idéntico.**
- **Solo cambia el test de contrato de sesiones:**
  - Está en `services/session/test-real/` y no en `test/contract/`.
  - Llama al servicio con `internalRequest`, como los demás tests de contrato. Con supertest a secas recibía 401, porque `main` ya exige el token interno.

## Qué comprobé

En un clon limpio de `a73c925`:

| Chequeo | Resultado |
|---|---|
| build, tsc, lint y `check:a4` | exit 0 |
| `pnpm -r run test` | exit 0; 1270 tests de Jest |
| `pnpm test:hardening` con `TZ=UTC` | exit 0; el test de contrato movido se ejecuta y pasa |
| `checkout.duplicates.test.tsx` con el panel de `be0d529` | 5 de 5 fallan |

El test de contrato protege algo que el servidor de `main` ya cumplía, así que no tiene rojo.

## En qué fijarte en el navegador

- **Una mesa con dos sesiones** muestra un botón por sesión. Esos botones miden 36 px de alto, menos que los 44 px del token táctil. No lo cambié porque pediste aplicar el commit sin más; es un arreglo pequeño si lo quieres.
- **Dos sesiones activas en la misma mesa** no deberían darse con el servidor actual, así que hay que forzarlas para verlo. Tal vez baste con los tests.
