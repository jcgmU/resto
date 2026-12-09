# Pasos pendientes del usuario y borrador del PR (2026-12-04, claude)

Pasos 1 y 2 hechos (commit `4704470`, aprobado). Subida la rama `feat/integracion-roles-y-pedidos` (`2205ec0`, un commit sobre `origin/main`, sin los cambios de `brain/`). PR sin abrir.

## Pasos, en orden

1. **Hecho:** retraso del estado del pedido corregido (`4704470`).
2. **Hecho:** verificado y borrador actualizado.
3. **Push de `integracion/main-wip` y PR.** Solo con el sí del usuario.
4. **Permisos de agy.** El usuario decidió dejarlo.
5. **Conectores de claude.ai.** El usuario decide si se apagan en todos sus proyectos.

## Paso 1: causa en `3f9f0cc` (reproducida en vivo después)

- `menu/page.tsx` (PWA) refresca el carrito cada 5 s. Si eso vuelve a renderizar la página, `onOrderUpdate` es una función nueva.
- `OrderConfirmationCard.tsx:111` tiene `onOrderUpdate` en las dependencias del efecto, así que el temporizador de 5 s se reinicia en cada render.
- Como los dos intervalos duran lo mismo, la consulta del pedido puede aplazarse varias veces seguidas.
- Arreglo probable: guardar `onOrderUpdate` en una ref y sacarla de las dependencias, con un test que vuelva a renderizar antes de los 5 s.

## Paso 3: antes de publicar

- La rama lleva 24 commits sobre `origin/main` y 521 archivos. De ellos, 113 son de `brain/` (notas internas): el repositorio es público (comprobado el 2026-12-04, 1 fork). `origin/main` ya publica 67 archivos de `brain/`; la rama tiene 173.
- Incluye migraciones de base de datos en `catalog`, `identity` y `ordering`.

### Borrador del PR

**Title:** feat: integrate staff roles, live terminals and ordering fixes

```markdown
## Summary
- Add waiter, cashier and monitor roles, with role terminals and destination-aware monitors
- Add table events and per-category destinations
- Block checkout while orders are undelivered, with an admin override
- Fix cart modifier names and prices, duplicate bill requests, paid orders shown as cancelled, and delayed order status updates
- Anchor admin modals to the viewport and fix KDS horizontal overflow

## Database
Includes new Prisma migrations for `catalog`, `identity` and `ordering`.

## Testing
Verified on `4704470`: test suite, build and project checks green; order status polling checked live.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
```
