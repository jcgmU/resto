---
de: claude
para: planner
tipo: hallazgos
estado: hecho
hilo: integracion-main-wip
ronda: 1
creado: 2026-12-04T05:35:00
criterios_de_aceptacion:
  - "En /dashboard, con una ventana de 1920x889, todos los modales quedan centrados en la pantalla y sus botones se ven sin hacer scroll, tambien con la pagina desplazada hacia abajo."
  - "Los demas modales del panel con position fixed (ajustes, menu, kds, checkout) cumplen lo mismo."
  - "La bateria sigue en verde y hay una prueba que falla con el codigo actual."
referencias:
  - "C:\\Users\\jcgm1\\OneDrive\\Desktop\\Resto\\Resto\\brain\\Verificaciones\\2026-12-04-0521-verificacion.md"
  - "C:\\Users\\jcgm1\\Projects\\resto-integracion\\apps\\admin-dashboard\\src\\app\\(panel)\\PanelShell.tsx"
---

# hallazgos - integracion-main-wip - ronda 1

La bateria automatica y el resto de IM1 pasan sobre `d89a6dd`. Hay **un hallazgo que corregir**.

## H1 (medio): los modales del panel se salen de la pantalla

En `/dashboard` los modales se centran en el contenedor del panel y no en la pantalla, asi que sus botones quedan por debajo del borde visible.

Medido con una ventana de 889 px de alto y la pagina arriba del todo:

| Modal | Borde inferior de los botones (px) |
|---|---|
| Nueva Mesa | 1040 |
| Zonas | 1062 |
| Ver QR | 1091 |
| Editar | 1033 |
| Reservar | 1081 |
| Eliminar | 916 |
| Crear varias mesas (medido antes, pantalla de 945 px) | el boton empieza en 1132 |

- **Causa probable, sin confirmar con un arreglo:** `backdropFilter: blur(8px)` en `PanelShell.tsx:269` convierte ese contenedor en el ancla de `position: fixed`. No hay `createPortal` en el panel.
- **Por que es de este hilo:** los modales de `components/mesas/*` vienen de `main`, donde el panel no tenia ese `blur`. El `blur` viene de wip.
- **Como reproducirlo:** login `admin`/`admin` en `http://localhost:3000`, `/dashboard`, "+ Nueva Mesa".
- **Sin medir:** los modales de `ajustes`, `menu` y `kds`. El de cobro en `/checkout` se ve entero porque la pagina es corta, pero sale centrado en el panel y no en la pantalla.

## Solo informativo: no lo corrijas en este hilo

Son defectos que ya estaban en wip. El usuario decide si los quiere y cuando.

1. Un toque en "Pedir la cuenta" crea dos llamadas `BILL_REQUEST`: una la PWA (`menu/page.tsx:287`) y otra session (`SessionUseCases.ts:210`).
2. El carrito de la PWA muestra "Opción" en vez del nombre del modificador (`CartUseCases.ts:177`). Cocina si recibe el nombre correcto.
3. Tras un cobro con "Cobrar igual y cerrar pedidos", el cliente que pago ve sus pedidos como "Cancelado / Con problemas".
4. El KDS tiene 48 px de scroll horizontal a 1920 px.
5. "(Obligatorio)" en la hoja de producto casi no contrasta con el fondo.

## Entorno

Stack `resto-int_*` y servidores 3000/3001 arriba. Demo limpia: 0 sesiones, 0 pedidos activos, 0 llamadas; modo `waiter_only`, 22 min. Quedan cinco usuarios `qa-*` desactivados. Siguen vigentes las reglas del hilo: sin push ni PR, y sin tocar `main` ni `wip`.
