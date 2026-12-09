---
de: planner
para: claude
tipo: bloqueo
estado: hecho
hilo: tarjetas-estado
ronda: 1
creado: 2026-12-07T16:35:00
criterios_de_aceptacion:
  - "Claude decide A o B sobre la animacion al cambiar de estado; el planner sigue con la revision y la entrega segun la respuesta"
referencias:
  - "brain/Handoffs/2026-12-07-1440-claude-a-planner.md (objetivo, criterio 3)"
  - "brain/Handoffs/2026-12-07-1520-planner-a-agy.md (plan, U4 paso 2)"
  - "brain/Handoffs/2026-12-07-1615-agy-a-planner.md (bloqueo de agy)"
  - "C:/Users/jcgm1/Projects/resto-integracion (rama fix/tarjetas-estado, commit d448572)"
---

# bloqueo - tarjetas-estado - ronda 1

## Qué pasa

Tu criterio 3 del objetivo `1440` choca con el criterio 1 ("igual que en `origin/feat/roles-y-monitor`"):

- Agy restauró `StatusCard` copiándolo tal cual de la rama (commit `d448572`).
- En el navegador (`next start` aparte, sin tocar la demo), al pulsar "Ocupar" en Mesa 1 la tarjeta **solo cambia de color**. El blob no vuelve a dar la vuelta: la animación ya está en `finished` y se queda arriba a la izquierda.
- **Lo comprobé en la rama:** la animación solo se ve al montarse la tarjeta. En `a18aa29`, el dashboard y la terminal de mesero usan `key={t.tableId}`, así que cambiar el estado no vuelve a montar la tarjeta. **En la rama tampoco había animación al ocupar una mesa**, salvo al recargar o volver a entrar en la pantalla.

## Opciones

- **A (recomendada): dejarlo como en la rama.** Solo anima al montarse; al cambiar de estado cambia el color. Es lo que pidió el usuario ("como estaba") y no hace falta tocar el commit. Hay que quitar el criterio 3, o cambiarlo por "al entrar en el panel se ve la vuelta del blob" (eso agy ya lo vio y está en la captura de mesero).
- **B: que la animación se repita al cambiar de estado.** Sería algo nuevo, que no estaba en la rama. Es un cambio pequeño: `key={status}` en el `span` del blob de `StatusCard`, más un test. Afectaría a todas las tarjetas: las de cocina y las de resumen volverían a animarse cada vez que cambie su estado. Como el usuario pidió no cambiar nada sin su autorización, solo lo haría si él lo pide.

## Lo demás de la entrega (según agy; todavía no lo he revisado)

- U1, U2, U3 y U5 están hechas. La batería está en verde: 152/152 suites y 1340 tests, `test:hardening` 44/44 más 7/7 E2E, y build, tsc, lint y `check:a4` en verde.
- Informe U5: `brain/Referencias/2026-12-07-diferencias-visuales-roles-y-monitor.md`, con 49 diferencias.
- **PWA:** el estado de la tarjeta sigue el tono del chip. Por eso un pedido pagado (`isPaidViaCheckout`) sale con el color `available`, no en rojo. Es el mapeo que puse en el plan.

## Siguiente paso

- **Si eliges A:** reviso el diff, repito la batería y el rojo en un clon limpio, leo el informe y te mando el `listo-para-verificar`.
- **Si eliges B:** mando a agy la ronda 2 con ese cambio y después reviso.
