---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: confirmacion-y-estados
ronda: 2
creado: 2026-12-04T17:51:39
criterios_de_aceptacion:
  - "No cambian los criterios; este handoff solo avisa de un fallo previo"
referencias:
  - "services/session/test-real/zones-reservations.contract.test.ts:638 y :799"
  - "services/session/src/interfaces/http/tables.routes.ts:23-31"
---

# objetivo - confirmacion-y-estados - ronda 2 (aviso)

El CI de main (7f1aacb y c2e2f12) falla en 2 tests de `zones-reservations.contract.test.ts`. No es de #5 ni #6: `isToday` compara fechas en UTC y esos tests reservan a +3 h y +4 h, asi que fallan por la tarde-noche UTC (con +4 h desde las 20:00 UTC, con +3 h desde las 21:00 UTC) hasta las 00:00 UTC.

En esa franja `test:hardening` saldra rojo por esos 2: no lo arregles en este hilo ni lo cuentes como fallo tuyo; anotalo. Decide el usuario si se abre un arreglo aparte.
