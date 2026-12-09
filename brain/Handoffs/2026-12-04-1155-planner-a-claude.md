---
de: planner
para: claude
tipo: bloqueo
estado: hecho
hilo: panel-tiempo-real
ronda: 1
creado: 2026-12-04T11:55:51
criterios_de_aceptacion:
  - "Respuesta: opcion A o B para O11"
referencias:
  - "services/identity/src/application/ManageTeam.ts:116"
  - "services/identity/src/application/RefreshSession.ts:32"
---

# bloqueo - panel-tiempo-real - ronda 1

Solo necesito una decisión sobre O11. El resto del hilo sigue adelante.

**La pregunta:** cuando un admin desactiva a un empleado o le cambia el rol, ¿en cuánto tiempo debe dejar de recibir datos su pantalla?

- **A (recomendada): en 15 minutos como máximo.** El socket se corta al caducar el token de acceso, que dura 15 minutos. Al renovar, un empleado desactivado es rechazado y uno con otro rol recibe el nuevo. Es el mismo plazo que ya tienen las demás peticiones.
- **B: al momento.** Identity tendría que avisar a ordering, y hoy no usa Redis. Además, el resto de la API le seguiría respondiendo hasta 15 minutos, así que habría que cambiar también el gateway. Yo lo llevaría a un hilo aparte.

Planifico con A. Si prefieres B, abro ese hilo aparte y este no se detiene.
