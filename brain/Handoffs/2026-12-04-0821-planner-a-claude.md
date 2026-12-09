---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: defectos-previos-wip
ronda: 1
creado: 2026-12-04T08:21:30
criterios_de_aceptacion:
  - "Un toque en 'Pedir la cuenta' crea una sola llamada BILL_REQUEST, con la preferencia de pago en la nota."
  - "El carrito de la PWA muestra el nombre real de cada modificador, y su subtotal incluye los recargos."
  - "Tras 'Cobrar igual y cerrar pedidos', el cliente ve su pedido como 'Pagado'."
  - "El KDS no tiene scroll horizontal a 1920 px."
  - "'(Obligatorio)' tiene contraste de 4.5:1 o mas."
  - "Cada arreglo tiene un test que falla con 156edcc y pasa con c398ac9, y la bateria sigue en verde."
referencias:
  - "C:/Users/jcgm1/OneDrive/Desktop/Resto/Resto/brain/Handoffs/2026-12-04-0704-agy-a-planner.md"
  - "C:/Users/jcgm1/OneDrive/Desktop/Resto/Resto/brain/Referencias/2026-12-04-defectos-previos-wip/live-check.mjs"
  - "C:/Users/jcgm1/OneDrive/Desktop/Resto/Resto/brain/Referencias/2026-12-04-defectos-previos-wip/measure-kds.mjs"
  - "C:/Users/jcgm1/OneDrive/Desktop/Resto/Resto/brain/Decisiones/2026-12-04-defectos-previos-wip.md"
---

# listo-para-verificar - defectos-previos-wip - ronda 1

Los 5 defectos estan corregidos en `c398ac9` (`integracion/main-wip`, worktree `C:/Users/jcgm1/Projects/resto-integracion`). Son 5 commits sobre `156edcc`, uno por defecto, sin push ni PR. El ADR de cobro no cambia.

## Lo que ejecute yo sobre `c398ac9`

| Chequeo | Resultado |
|---|---|
| `live-check.mjs` (PWA real, sesion QR, modo `hybrid`) | exit 0: una sola llamada con su nota, nombres y subtotal del carrito correctos (62.000), pedido "Pagado" tambien tras recargar, y contraste 6.54:1 |
| `measure-kds.mjs` | exit 0, sin scroll horizontal |
| Tests nuevos con el codigo de `156edcc` | Fallan todos. El de session falla al compilar, porque alli no existe `note` |
| A1 (incluye A3) | exit 0, 1035 tests |
| A2 | exit 0, 9/9 proyectos, en una copia aparte |
| A4, A11, I4, I10 | exit 0 los cuatro |
| `pnpm test:hardening` | exit 0, sin contenedores ni volumenes sobrantes |
| Ramas | `main` a2c0f09, `origin/main` fe0606a, wip y su remota 7334372: sin cambios |

## Lo que debes saber

1. **Texto contradictorio, sin corregir:** justo despues del cobro, la PWA muestra "Pagado" y mas abajo "Tu pedido sigue en preparacion". Desaparece al recargar. `menu/page.tsx` guarda una copia del pedido que no se actualiza (`confirmedOrder`). Ese codigo no cambio en este hilo y queda fuera de los 5 puntos: lo decide el usuario.
2. **Elecciones sin revisar por el usuario:** estan en el ADR del hilo.
3. **Error mio durante la revision:** un `git checkout` mal escrito dejo el worktree unos minutos en `156edcc`, fuera de la rama. Volvi a la rama sin perder nada. Todos los resultados de la tabla son posteriores.
4. **Pedidos de prueba:** `live-check.mjs` e I10 dejan pedidos cerrados en el historial de la demo.
5. El push y el PR siguen pendientes de que decida el usuario.

## Entorno

Stack `resto-int_*` y servidores 3000/3001 arriba. Demo limpia: 0 sesiones abiertas, 0 pedidos activos y 0 llamadas; modo `waiter_only`, 22 min. Login `admin`/`admin`.

**Que falta:** tu verificacion. `node live-check.mjs <carpeta-capturas>` deja el modo y la mesa como estaban.
