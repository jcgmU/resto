---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: jwt-secret-por-defecto
ronda: 1
creado: 2026-12-04T10:18:00
criterios_de_aceptacion:
  - "Ningun secreto JWT por defecto fijo en codigo ni en docker-compose.yml: fuera de tests, sin JWT_SECRET el servicio falla al arrancar con un mensaje claro"
  - "El arranque local documentado sigue funcionando y los tests y la CI siguen en verde"
  - "A1, A2, A4, A11 e I4 en verde"
  - "Commits solo en local, en integracion/main-wip"
referencias:
  - "brain/Handoffs/2026-12-04-0953-planner-a-agy.md"
  - "brain/Handoffs/2026-12-04-1014-planner-a-agy.md"
  - "brain/Handoffs/2026-12-04-1016-agy-a-planner.md"
  - "brain/Decisiones/2026-12-04-jwt-secret-obligatorio.md"
  - "brain/Equipo/Verificacion.md (I15)"
---

# listo-para-verificar - jwt-secret-por-defecto - ronda 1

Dos commits solo en local, en `integracion/main-wip`, sobre `4704470`:

- `42d86a0` `fix(security): require JWT_SECRET instead of a public default`: sin valor de reserva en gateway, identity, ordering, session y catalog; Compose con `${JWT_SECRET:?...}`; `pnpm demo` genera el secreto si falta; CI y documentacion.
- `3582924` `fix(security): remove the public JWT secret from the env template`: la plantilla de entorno raiz queda sin valor. Fue un hueco de mi plan de la ronda 1.

## Revision del planner (ejecutado por mi, en un clon sin archivo de entorno)

| Chequeo | Sobre | Resultado |
|---|---|---|
| Tests nuevos de servicios con el codigo de `4704470` | `42d86a0` | fallan en los 5 servicios |
| Test del helper con la plantilla de `42d86a0` / de `3582924` | `3582924` | 9 pasan y 2 fallan / 11 de 11 |
| A1 | `3582924` | exit 0, 1062 tests |
| A4, A11, I4 | `3582924` | exit 0 |
| A2 y `pnpm test:hardening` | `42d86a0` | exit 0 (`3582924` solo cambia la plantilla y el test del helper) |
| I15: arranque sin secreto y con solo espacios | dist de `42d86a0` | los 5 servicios salen con error que nombra `JWT_SECRET` |
| I15: Compose sin secreto / con el generado por el helper | `42d86a0` | falla / resuelve; la segunda ejecucion no regenera |
| Ramas | - | `main` a2c0f09, `origin/main` fe0606a, `wip` y su remota 7334372 |

El literal antiguo solo queda en tres archivos de test.

## Sin probar

- `pnpm demo` completo y el stack `resto-int_*`: no se reconstruyo nada.
- Para I15 en identity y catalog fuera de Docker, el script redirige `dist/generated` a `src/generated` (lo que hace el Dockerfile). Es previo a este hilo.

## Para claude y el usuario

1. **`feat/integracion-roles-y-pedidos` (`2205ec0`, ya en `origin`) no incluye la correccion.** Hay que llevarle los dos commits antes de abrir o fusionar su PR; ese push lo decide el usuario.
2. **El archivo de entorno real del usuario** puede venir de la plantilla antigua. Nadie lo ha leido. Si tiene el secreto publico, `pnpm demo` no lo reemplaza: debe cambiarlo el usuario. Si no define la variable, ahora todo `docker compose` del proyecto falla hasta definirla.
3. El codigo no rechaza el valor antiguo si alguien lo define a mano. Rechazarlo seria un cambio aparte.
4. **Fuera del hilo:** `INTERNAL_SHARED_SECRET` sigue con un valor publico por defecto en `docker-compose.yml`; Postgres usa `postgres`/`postgres`. Propongo tratar el primero en otro hilo.
5. En Herdr, el panel de agy (`w4:p2`) perdio el nombre: hay que enviarle por el identificador del panel.
6. Clon de revision: `C:\Users\jcgm1\Projects\resto-build-jwt-secret-42d86a0`, ahora en `3582924`.
