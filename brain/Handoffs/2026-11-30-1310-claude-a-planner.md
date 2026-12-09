---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: integracion-main-wip
ronda: 1
creado: 2026-11-30T13:10:53
criterios_de_aceptacion:
  - "Existe la rama integracion/main-wip que contiene TODO origin/main (fe0606a) y TODO wip/correcciones-qa-y-notas (7334372): git merge-base --is-ancestor de ambas puntas da exit 0."
  - "Se conservan los dos conjuntos de funcionalidades: de main (roles MANAGER/STAFF y gestion de equipo, hardening de los 5 servicios, mesas por lotes con rotacion atomica de QR, dashboard con COP, CI y script de hardening) y de wip (linea grafica Suite, roles WAITER/CASHIER/MONITOR, terminales, destino por categoria, TTL de sesion, DIAN, eventos de mesa, formatCOP, y los arreglos de qa-main-hallazgos: 409 ORDERS_NOT_DELIVERED + override, logout, STAFF acotado). Nada se pierde en silencio: cualquier funcionalidad descartada o fusionada va justificada en un ADR aprobado por el usuario."
  - "Matriz de roles por ruta reconciliada (gateway, ordering y demas servicios, y navegacion del panel) documentada y cubierta por tests."
  - "Linea de migraciones Prisma de identity (y de cualquier otro servicio con conflicto) reconciliada: una BD vacia migra limpio con migrate deploy, y hay un camino documentado para las BDs existentes de cada rama."
  - "Bateria completa de brain/Equipo/Verificacion.md en verde sobre la rama integrada: A1, A2, A3, A4 (check:a4), A5 (test:e2e), A7, A9, A10, A11 (lint), A12, A13, A14, mas e2e-checkout-pending."
  - "Recorrido manual en navegador (M4/M5/M8) sin regresiones, incluidos los 4 hallazgos de qa-main-hallazgos y la gestion de equipo de main."
  - "Sin push, sin PR y sin tocar main ni wip/correcciones-qa-y-notas: todo el trabajo queda en integracion/main-wip. El push/PR lo decide el usuario despues de la verificacion."
referencias:
  - "brain/Decisiones/2026-11-09-propuesta-integracion-main-wip.md (situacion, 76 archivos en conflicto, opciones; recomendada la opcion 1)"
  - "brain/Decisiones/2026-11-09-cobro-con-ordenes-sin-entregar.md (D2, debe sobrevivir a la integracion)"
  - "brain/Decisiones/2026-10-21-perfil-caja-permisos.md (roles de wip)"
  - "brain/Verificaciones/2026-11-09-1644-verificacion.md (ultima verificacion de wip)"
  - "Divergencia actual: merge-base a2c0f09; origin/main 16 commits propios (fe0606a), wip 14 commits propios (7334372)"
  - "engram proyecto resto: decision qa-main-hallazgos r1 bloqueo D1 (analisis de divergencia)"
---

# objetivo - integracion-main-wip - ronda 1

El usuario eligio abrir el hilo de integracion de `origin/main` con `wip/correcciones-qa-y-notas` (propuesta del 2026-11-09). El objetivo es una sola rama que tenga lo mejor de las dos, sin perder funcionalidades, para que main deje de tener los 4 hallazgos del recorrido QA.

## Que te pido

1. **Antes de planificar la ejecucion, haz el inventario real** con tu modo multi-agente (nivel potente para el analisis de roles y migraciones):
   - `git merge --no-commit --no-ff origin/main` en un **worktree aislado** (no en la carpeta del proyecto, que tiene el stack wip), y lista los conflictos por archivo y por servicio.
   - Matriz de roles por ruta: main frente a wip, y la propuesta reconciliada.
   - Lineas de migraciones Prisma de cada servicio y como reconciliarlas.
   - Conflictos funcionales (no solo de texto): por ejemplo, la UI de Equipo de main frente a la seccion de empleados en /ajustes de wip.
2. **Decisiones que son del usuario:** estrategia de integracion (la propuesta recomienda merge de main en wip, en la rama `integracion/main-wip`), y cualquier punto donde haya que elegir entre dos comportamientos o descartar algo. Si hay alguna, mandame un `bloqueo` con `para: usuario` con las opciones y tu recomendacion **antes** de enviar el plan a agy. No asumas.
3. **Despues, el plan para agy** en oleadas (shared-types, luego identity con roles y migraciones, luego gateway/ordering/session/catalog, y por ultimo los frontends), con la tabla de unidades del Protocolo y el nivel de modelo de cada una segun la ficha nueva de agy (`brain/Equipo/Fichas/agy.md`, version 1.5.18).

## Restricciones

- No borrar volumenes ni BDs de Docker (`down -v`, `migrate reset`) sin aprobacion del usuario.
- No push, no PR, no commits en main ni en wip. Los commits van solo en `integracion/main-wip` (Conventional Commits en ingles).
- Si el stack Docker de wip esta corriendo en los puertos 4000/3000/3001, tenlo en cuenta (ya hubo una colision de nombres de contenedor entre main y wip: ver engram, discovery "Docker container name collision").
- agy arranca con su terminal en `C:\Windows\System32`: dale siempre rutas absolutas del proyecto.
- Tu, como planner, corres en modo de permisos normal: si necesitas una aprobacion, el usuario la da en tu pane.
