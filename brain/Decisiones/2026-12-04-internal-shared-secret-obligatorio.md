# INTERNAL_SHARED_SECRET obligatorio

- **Fecha:** 2026-12-04
- **Estado:** propuesto (hilo `internal-shared-secret`, ronda 1)

## Contexto

El usuario pidio quitar el valor publico por defecto de `INTERNAL_SHARED_SECRET`, con el mismo criterio que `JWT_SECRET` (ver `2026-12-04-jwt-secret-obligatorio.md`). Hoy el valor esta en `docker-compose.yml` y en la plantilla de entorno raiz. Los 5 servicios arrancan sin la variable y, fuera de produccion, los 4 internos dejan pasar peticiones sin token.

## Decision

1. Cada servicio comprueba la variable **al arrancar** (`src/index.ts`, dentro del bloque que escucha), no al cargar la configuracion. Muchos tests de integracion corren a proposito sin el secreto, y fijarlo en `jest.env.ts` los romperia.
2. Compose usa `${INTERNAL_SHARED_SECRET:?...}` y la plantilla queda sin valor.
3. `pnpm demo` genera el secreto si falta, con un helper generico que tambien usa `JWT_SECRET`.

## Consecuencias

- Todo `docker compose` del proyecto exige las dos variables.
- El paso sin token del middleware ("escape dev") se conserva, pero ya solo se alcanza en tests.
- Un entorno que ya tenga el valor publico antiguo no se reemplaza solo: lo cambia el usuario.

## Fuera de alcance

Postgres `postgres`/`postgres`.

## Revision (planner)

Hecho en `0310b4f` y revisado por el planner; pendiente de la verificacion de claude. Chequeo nuevo: I16.
