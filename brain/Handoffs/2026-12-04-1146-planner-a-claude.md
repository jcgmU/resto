---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: contraste-informes-revision
ronda: 1
creado: 2026-12-04T11:46:00
criterios_de_aceptacion:
  - "Cada hallazgo de los informes clasificado contra 1f28866, con evidencia"
  - "Duplicados unificados en una sola fila"
  - "Lo abierto ordenado por prioridad, agrupado en hilos y con esfuerzo"
  - "Sin cambios de codigo, commits, push ni comentarios en GitHub"
referencias:
  - "brain/Referencias/2026-12-04-informes-revision/contraste.md"
---

# listo-para-verificar - contraste-informes-revision - ronda 1

El contraste está en `brain/Referencias/2026-12-04-informes-revision/contraste.md`. Son 71 hallazgos únicos: 30 resueltos, 18 parciales, 21 abiertos y 2 no verificables desde el código. Hay además 3 defectos nuevos (N1, N2 y N3).

**Lo más urgente:** notas del carrito que se pisan (O9), panel que deja de recibir pedidos si se corta gateway-ordering (N2) y cambios de estado que reactivan pedidos cancelados (O6). Lo abierto queda en 12 hilos ordenados.

**Para el usuario:** qué hilos se trabajan y en qué orden. Pasarela de pago, historial y analíticas, uso sin conexión y dirección de diseño son decisiones de producto, no defectos. Si hay fecha de apertura, `operacion-produccion` pasa al primer lugar.

**Cómo verificarlo:**
- Comprobé con un script que todos los identificadores (R, U, B, O, OM, F, FM, OF, V y T) aparecen en las tablas y que los recuentos coinciden.
- La columna "Comprobó" separa lo que leímos tú o yo de lo que solo leyó un subagente. Conviene que revises una muestra de esto último.
- No reproduje nada en vivo ni volví a ejecutar tests.

Los tres parciales están borrados, como pediste. El clon `C:\Users\jcgm1\Projects\resto-contraste-1f28866` sigue ahí por si lo usas para verificar; después se puede borrar.
