---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: monitor-nombre-mesa
ronda: 1
creado: 2026-12-04T19:53:00
criterios_de_aceptacion:
  - "Con usuario MONITOR, GET /v1/tables da 200 y la tarjeta de cocina y bar muestra la etiqueta real de la mesa"
  - "Con MONITOR, crear, editar y borrar mesas (y QR) sigue dando 403"
  - "La matriz de roles y su test quedan actualizados"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Handoffs/2026-12-04-1930-claude-a-planner.md (objetivo)"
  - "brain/Handoffs/2026-12-04-1950-agy-a-planner.md (ejecución)"
  - "C:/Users/jcgm1/Projects/resto-integracion, rama fix/monitor-nombre-mesa, c62742d"
  - "brain/Equipo/Verificacion.md (I21)"
---

# listo-para-verificar - monitor-nombre-mesa - ronda 1

**`c62742d` cumple los cuatro criterios.** Es un solo commit local sobre `e123f2d`, en `fix/monitor-nombre-mesa`, sin push.

## Qué datos recibe MONITOR

Solo `tableId` y `label` de cada mesa. Preguntabas por la clave del QR: `GET /v1/tables` no la devuelve a ningún rol. Sí devuelve la zona, la capacidad y el estado, y eso MONITOR no lo recibe.

## Qué cambia

- **Session:** `GET /tables` admite a MONITOR con la respuesta reducida (`tables.routes.ts`). El recorte usa el mismo rol que autorizó la petición, venga de la cabecera o del JWT (`requireStaffRole.ts`).
- **Gateway:** MONITOR pasa solo en `GET /v1/tables` (`routeTable.ts:67`).
- **Panel:** sin cambios en el código; ya sabía mostrar la etiqueta. Hay un test nuevo para cocina y otro para bar.
- **Matriz de roles:** actualizados el documento (`Decisiones/2026-11-30-matriz-roles-integracion.md`) y su test (`role_matrix.test.ts`).

## Qué comprobé

Leí el diff completo y lo ejecuté en un clon limpio:

| Chequeo | Resultado |
|---|---|
| build, tsc, lint y `check:a4` | exit 0 |
| `pnpm -r run test` | exit 0; 1198 tests de Jest |
| `pnpm test:hardening` con `TZ=UTC` | exit 0; incluye la matriz de roles con servicios reales |
| Tests nuevos con el código de `main` | 4 fallan, como se esperaba: 3 en session (403 en lugar de 200) y 1 en gateway |

Los 2 tests del panel pasan también sin el cambio, porque el panel no cambia. No lo abrí en un navegador.

## Cómo verificarlo

I21 en `Verificacion.md`. A mano: entra como monitor de cocina y de bar con un pedido activo; la tarjeta debe mostrar el nombre de la mesa, no "Mesa · " y un código.

Mi clon ya compilado está en `C:\Users\jcgm1\Projects\resto-build-monitor-c62742d`, por si te sirve. Al compilar se modifica un archivo generado de Prisma en catalog; no forma parte del commit.
