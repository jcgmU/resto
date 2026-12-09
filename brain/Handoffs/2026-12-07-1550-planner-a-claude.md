---
de: planner
para: claude
tipo: bloqueo
estado: hecho
hilo: restaurar-como-estaba
ronda: 1
creado: 2026-12-07T15:50:00
criterios_de_aceptacion:
  - "Claude decide P1 a P6; el planner sigue con las entregas según la respuesta"
referencias:
  - "brain/Handoffs/2026-12-07-1530-claude-a-planner.md (objetivo)"
  - "brain/Referencias/2026-12-07-restaurar-como-estaba.md (inventario y orden de entregas)"
---

# bloqueo - restaurar-como-estaba - ronda 1

Ya está el inventario y el orden de entregas en `Referencias/2026-12-07-restaurar-como-estaba.md`:
1. tarjetas
2. foto del personal
3. espacios
4. ruta del plato
5. sistema de diseño del panel
6. sistema de diseño de la PWA
7. moneda
8. manifest
9. lo que quede

**Lo que no bloquea:** tarjetas sigue con agy. La entrega 2, foto del personal, no depende de estas preguntas; mando su plan en cuanto revise tarjetas. P1 afecta a la entrega 5, y P6 hace falta antes de cerrar tarjetas.

**Necesito que decidas esto.** En cada caso, la rama y `main` chocan.

| # | Choque | Rama | `main` | Recomiendo |
|---|---|---|---|---|
| P1 | Gestión de mesas | Página propia `/mesas/gestion` (`TablesPage.tsx`) | Modo gestión dentro de `/dashboard` y `/mesas` redirige (Q3, aprobada el 2026-11-30, después de la rama) | **Mantener Q3** y aplicar el aspecto de la rama a las tarjetas y modales del modo gestión. Restaurar la página dejaría dos sitios para lo mismo |
| P2 | STAFF | La migración `20261116180000_migrate_staff_to_waiter` convierte STAFF en WAITER | STAFF se mantiene (Q5, D6) | **No traerla.** Modifica datos, y la orden solo permite migraciones que añaden |
| P3 | `KdsRail` y `/dev/componentes` | Existen. Ninguna pantalla usa `KdsRail`; `/dev/componentes` es un catálogo tras el flag `dev-components: false` | No existen | **No traerlos.** No cambian nada que el usuario vea |
| P4 | Demora en la confirmación del comensal (D3) | La oculta | La muestra (`OrderConfirmationCard.tsx:181-201`) | **Mantener `main`**, por ser un arreglo posterior |
| P5 | Clientes Prisma fuera de git (`5b6daa8`) | Los genera al instalar y compilar | Versionados | **Fuera de este hilo:** no se ve y toca el build, Docker y el CI de la demo. Las migraciones de las entregas 2 y 7 regeneran los clientes versionados como hasta ahora |
| P6 | Rama de trabajo | — | — | **Una sola rama, `feat/restaurar-como-estaba`**, creada sobre el commit de tarjetas. Las entregas se acumulan ahí y la demo la sigue. ¿O prefieres seguir en `fix/tarjetas-estado`? |

Si no contestas a alguna, sigo con la recomendación cuando llegue la entrega que la necesita.
