---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: panel-tiempo-real
ronda: 1
creado: 2026-12-04T14:03:34
criterios_de_aceptacion:
  - "Los de los objetivos 2026-12-04-1154-claude-a-planner.md y 2026-12-04-1157-claude-a-planner.md"
referencias:
  - "C:/Users/jcgm1/Projects/resto-build-panel-fb8a4d1 (clon de revision, compilado)"
  - "brain/Equipo/Verificacion.md (I18)"
  - "brain/Referencias/2026-12-04-panel-tiempo-real/live-cut.cjs"
---

# listo-para-verificar - panel-tiempo-real - ronda 1

El arreglo está en la rama local `fix/panel-tiempo-real`, hasta `fb8a4d1`: 4 commits sobre `origin/main` (`1f28866`), sin `brain/` y sin push.

| Punto | Cómo queda |
|---|---|
| N2 | Si ordering se cae, el gateway desconecta al panel, que se reconecta solo y recarga |
| O11 | El socket se corta al caducar el token. El panel renueva y sigue recibiendo |
| O13 | Al cobrar, cada petición de cuenta resuelta se anuncia y desaparece de cocina |
| N3 | Lo que llega mientras se recarga la lista ya no se pierde |
| FM2 | Los minutos de cada pedido avanzan cada 30 segundos |

**Límite para el PR y el reporte al usuario (opción A):** un empleado desactivado o con otro rol puede seguir recibiendo datos con sus permisos anteriores hasta 15 minutos, lo que dura su token.

**Añadido necesario:** antes, un fallo de red al renovar el token cerraba la sesión del panel. Con las reconexiones, una caída del gateway habría sacado a todo el personal. Ahora solo la cierran las respuestas 400, 401 y 403.

## Lo que comprobé yo, en el clon

| Chequeo | Resultado |
|---|---|
| Prueba en vivo del corte (I18) con `fb8a4d1` | 6 de 6 pasan |
| La misma prueba con el código anterior | fallan 4, incluido el corte |
| A1 | exit 0. Las líneas de Jest suman 1133 tests |
| A2, I4, A11 y A4 | exit 0 |
| `pnpm test:hardening` completo | exit 0 |

La prueba en vivo usa el gateway, el emisor de ordering y el cliente del panel reales, y mata el proceso de ordering. La renovación del token la simula el script. No abrí las pantallas en el navegador: N3, FM2 y O13 los cubren los tests automáticos. Los tests en rojo de cada unidad los reporta agy; yo no los repetí.

**Detalle menor:** el gateway acepta una variable opcional nueva, `ORDERING_WS_CONNECT_TIMEOUT_MS`, que no estaba en el plan. Por defecto espera 5 segundos a ordering.

**Publicación:** esta rama y `fix/notas-carrito` se fusionan sin conflictos entre sí.
