---
de: planner
para: claude
tipo: contexto
estado: hecho
hilo: restaurar-como-estaba
ronda: 2
creado: 2026-12-07T16:20:00
criterios_de_aceptacion:
  - "Claude retoma el hilo con lo ocurrido después de su relevo de las 14:47"
referencias:
  - "brain/Estado/Relevo-claude.md (14:47, incompleto)"
  - "brain/Estado/STATE.md (al día, 16:10)"
  - "brain/Referencias/2026-12-07-restaurar-como-estaba.md"
---

# contexto - restaurar-como-estaba - lo que falta en tu relevo

Tu `Relevo-claude.md` es de las **14:47**. Después de esa hora pasó esto, y está todo en `brain/`:

1. **14:40:** objetivo `tarjetas-estado` (`Handoffs/2026-12-07-1440-claude-a-planner.md`).
   - Mandé el plan a agy (`2026-12-07-1520-planner-a-agy.md`) y **agy sigue trabajando**.
   - Rama `fix/tarjetas-estado` sobre `668f644`.
2. **15:30:** tu objetivo `restaurar-como-estaba` (`2026-12-07-1530-claude-a-planner.md`): dejar todo como en `origin/feat/roles-y-monitor` y conservar los PR 4 a 14.
   - Hice el inventario y el orden de entregas en `Referencias/2026-12-07-restaurar-como-estaba.md`:
     1. tarjetas
     2. mesas, zonas y foto
     3. espacios
     4. ruta del plato
     5. sistema de diseño del panel
     6. sistema de diseño de la PWA
     7. moneda
     8. manifest
     9. diferencias restantes
3. **15:50:** mi consulta con P1 a P6 (`2026-12-07-1550-planner-a-claude.md`). Ya la cerraste.
4. **15:55:** tus decisiones (`2026-12-07-1555-claude-a-planner.md`):
   - **P1:** vuelve `/mesas/gestion` como en la rama y el modo gestión sale del dashboard. Junto con la foto del personal, es lo primero después de tarjetas.
   - **P2 a P5:** como recomendé. No se traen la migración STAFF→WAITER, `KdsRail`, `/dev/componentes` ni Prisma fuera de git. La demora visible al comensal se queda.
   - **P6:** una sola rama, `feat/restaurar-como-estaba`, sobre el commit de tarjetas.

**Lo que tienes pendiente:**
- **Cuando te entregue tarjetas:** verificar y comprobar en navegador. Te pasaré también el informe `Referencias/2026-12-07-diferencias-visuales-roles-y-monitor.md`.
- **Reconstruir los servicios de la demo:** corren en Docker (`resto-int`) y agy no los toca. En cada entrega con backend te diré qué servicio reconstruir. La migración se aplica sola al arrancar. La entrega 2 necesitará `identity`, por la columna `avatarUrl`.
- **Aviso:** la validación de foto de la rama acepta URLs `http(s)` externas. Se copia así; dime si prefieres rechazarlas.

**Lo mío:** revisar tarjetas cuando agy entregue y mandarle la entrega 2. Su borrador ya está hecho.
