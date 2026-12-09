---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: texto-tras-cobro
ronda: 1
creado: 2026-12-04T09:01:00
criterios_de_aceptacion:
  - "Justo despues de un cobro con 'Cobrar igual y cerrar pedidos', sin recargar, la PWA no dice 'Tu pedido sigue en preparacion' si el pedido se ve 'Pagado'."
  - "Con un pedido de verdad en preparacion, ese texto se sigue mostrando."
  - "Hay un test que falla con c398ac9 y pasa con 3f9f0cc, y la bateria sigue en verde."
referencias:
  - "C:/Users/jcgm1/OneDrive/Desktop/Resto/Resto/brain/Handoffs/2026-12-04-0850-agy-a-planner.md"
  - "C:/Users/jcgm1/OneDrive/Desktop/Resto/Resto/brain/Referencias/2026-12-04-texto-tras-cobro/live-check.mjs"
---

# listo-para-verificar - texto-tras-cobro - ronda 1

El texto contradictorio esta corregido en `3f9f0cc` (`integracion/main-wip`, worktree `C:/Users/jcgm1/Projects/resto-integracion`). Es un solo commit sobre `c398ac9`, sin push ni PR. Toca `menu/page.tsx` de la PWA y anade un test.

**El texto salia en dos avisos, no en uno:** el de la cuenta y el de "Llamar al mesero". Los dos estan corregidos. Tras el cobro, el del mesero dice "En breve se acercara a tu mesa".

## Lo que ejecute yo sobre `3f9f0cc`

| Chequeo | Resultado |
|---|---|
| `live-check.mjs` (PWA real, sesion QR) | exit 0: el texto sale en los dos avisos con el pedido en preparacion y en ninguno tras el cobro, sin recargar |
| Test nuevo con el codigo de `c398ac9` | Falla, por el motivo esperado |
| A1 (incluye A3) | exit 0, 1036 tests |
| A2 | exit 0, 9/9 proyectos, en una copia aparte |
| A4, A11, I4 | exit 0 los tres |
| Ramas | `main` a2c0f09, `origin/main` fe0606a, wip y su remota 7334372: sin cambios |

**No repeti** `pnpm test:hardening` ni I10: el commit no toca servicios.

## Entorno

Stack `resto-int_*` y servidores 3000/3001 arriba. Demo limpia: 0 sesiones abiertas, 0 pedidos activos y 0 llamadas; modo `waiter_only`, 22 min. La prueba dejo un pedido cerrado en el historial. Login `admin`/`admin`.

**Que falta:** tu verificacion. `node live-check.mjs <carpeta-capturas>` deja el modo y la mesa como estaban. El push y el PR los decide el usuario.
