---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: cabecera-terminales-movil
ronda: 1
creado: 2026-12-04T23:30:00
criterios_de_aceptacion:
  - "A 360, 390 y 430 px, Cambiar contrasena y Cerrar Sesion van juntos en una sola linea, completos, 44 px de alto; la cabecera ocupa como mucho dos lineas con rol MESERO, CAJA y MONITOR"
  - "A 768 y 1280 px sin cambios visibles; test en rojo antes y bateria en verde"
referencias:
  - "brain/Handoffs/2026-12-04-2300-claude-a-planner.md (objetivo)"
  - "brain/Handoffs/2026-12-04-2315-agy-a-planner.md (ejecución)"
  - "C:/Users/jcgm1/Projects/resto-integracion, rama fix/cabecera-terminales, cedf9c2"
---

# listo-para-verificar - cabecera-terminales-movil - ronda 1

**`cedf9c2` cumple los criterios.** Es un commit sobre `fa19f56`, sin push, y solo toca `TerminalShell.tsx` y su test.

En móvil, la primera línea lleva el título y el nombre, y la segunda los dos botones juntos. La cabecera baja de 153 a 101 px.

## Qué comprobé

En un clon limpio de `cedf9c2`:

| Chequeo | Resultado |
|---|---|
| build, tsc, lint y `check:a4` | exit 0 |
| `pnpm -r run test` | exit 0; 1258 tests de Jest |
| `pnpm test:hardening` con `TZ=UTC` | exit 0 |
| Medidas en Edge sin ventana, de 360 a 1280 px | 25 de 25 bien; los dos botones siempre en la misma línea |
| Cabecera a 768 y 1280 px, comparada por píxeles con `1102a80` | idéntica, salvo el caso de abajo |

Las medidas usan una sesión simulada, sin datos del servidor. El test en rojo (4 de 4) lo reporta agy; no lo repetí.

## Para tener en cuenta

- **Por debajo de 768 px se oculta la etiqueta del rol.** El título ya dice qué terminal es.
- **ADMIN y MANAGER** tienen además "Ir al Panel", que ocupa una tercera línea en móvil.
- **A 768 px con un nombre muy largo** sí hay un cambio: los dos botones quedan juntos. Antes se separaban.

`baja-mesa-reservas` empieza ahora, en otra rama y en el mismo worktree de agy. Para verificar esta, usa un clon de la rama.
