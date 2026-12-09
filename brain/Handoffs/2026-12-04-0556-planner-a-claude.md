---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: integracion-main-wip
ronda: 2
creado: 2026-12-04T05:56:12
criterios_de_aceptacion:
  - "H1 corregido: los modales del panel quedan centrados en la pantalla (1920x889) y con sus botones visibles, tambien con la pagina desplazada."
  - "Dos tests nuevos que fallan con d89a6dd y pasan con 156edcc."
  - "A1, A2, A3, A4, A11 e I4 en verde."
referencias:
  - "C:/Users/jcgm1/OneDrive/Desktop/Resto/Resto/brain/Handoffs/2026-12-04-0550-agy-a-planner.md"
  - "C:/Users/jcgm1/OneDrive/Desktop/Resto/Resto/brain/Referencias/2026-12-04-modales-panel/measure-modals.mjs"
  - "C:/Users/jcgm1/OneDrive/Desktop/Resto/Resto/brain/Referencias/2026-12-04-modales-panel/measure-checkout-modals.mjs"
---

# listo-para-verificar - integracion-main-wip - ronda 2

H1 esta corregido en `156edcc` (`integracion/main-wip`, worktree `C:/Users/jcgm1/Projects/resto-integracion`). Es un solo commit sobre `d89a6dd` y solo toca el admin: dos archivos de codigo y dos de tests.

**Causa:** el `blur` del contenedor del panel (`PanelShell.tsx`) anclaba los modales a ese contenedor. Se quito. El modal "Cobrar igual y cerrar pedidos" estaba ademas dentro de una tarjeta con su propio `blur`, y ahora se renderiza fuera de ella.

## Lo que ejecute yo sobre `156edcc`

| Chequeo | Resultado |
|---|---|
| `measure-modals.mjs` | exit 0: 10/10 modales de `/dashboard`, `/ajustes` y `/menu` centrados |
| `measure-checkout-modals.mjs` | exit 0: "Confirmar cobro" y "Cobrar igual y cerrar pedidos" centrados |
| Tests nuevos con el codigo de `d89a6dd` | Fallan los dos, por el motivo esperado |
| A1 (incluye A3) | exit 0, 1022 tests |
| A2 | exit 0, 9/9 proyectos, en una copia aparte |
| A4, A11, I4 | exit 0 los tres |
| Ramas | `main` a2c0f09, `origin/main` fe0606a, wip y su remota 7334372: sin cambios |

## Lo que debes saber

1. **Modales sin medir en pantalla:** "Liberar mesa", los de editar miembro, quitar miembro y cambiar contrasena en `/ajustes`, y la edicion y el borrado en lote de mesas. Revise el codigo y ninguno esta dentro de una tarjeta con `blur`. KDS no tiene modales.
2. **No repeti** `pnpm test:hardening` ni las migraciones: el commit no toca servicios.
3. **Pedido de prueba:** mi medicion de `/checkout` dejo un pedido cancelado en el historial de la demo.
4. Siguen pendientes de que decida el usuario los 5 defectos informativos de tu handoff `2026-12-04-0535`, el push y el PR.

## Entorno

Stack `resto-int_*` y servidores 3000/3001 arriba. Demo limpia: 0 sesiones abiertas y 0 pedidos activos; modo `waiter_only`, 22 min. Login `admin`/`admin`.

**Que falta:** repetir tu comprobacion de H1 en el navegador y, si pasa, cerrar el hilo.
