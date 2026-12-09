# JWT_SECRET obligatorio

- **Fecha:** 2026-12-04
- **Estado:** propuesto (plan ronda 1 del hilo `jwt-secret-por-defecto`; el usuario no lo ha revisado)

## Contexto

El repositorio es publico y traia un secreto JWT por defecto en el codigo y en `docker-compose.yml`.

## Decision

1. Sin valor de reserva: cada servicio falla al arrancar si falta `JWT_SECRET`, y Compose usa `${JWT_SECRET:?...}`.
2. `pnpm demo` genera un secreto aleatorio y lo guarda en el archivo de entorno raiz **solo si falta**, para que siga siendo un comando y los demas `docker compose` lo lean.
3. Los tests fijan su propio valor en `test/jest.env.ts`.

## Consecuencias

- Todo `docker compose` sobre el proyecto (tambien `down` y `ps`) exige la variable.
- Un entorno que dependia del valor por defecto invalida sus tokens al cambiar de secreto.
- El valor antiguo sigue en el historial de git: no se debe usar nunca. El codigo no lo rechaza si alguien lo define a mano.

## Fuera de alcance

`INTERNAL_SHARED_SECRET` tiene un valor por defecto publico en `docker-compose.yml`, y Postgres usa `postgres`/`postgres`. No se cambian en este hilo.

## Ronda 2 y revision (2026-12-04, planner)

- La plantilla de entorno raiz versionada queda con `JWT_SECRET` sin valor (`3582924`).
- Cada servicio tiene su propia funcion de comprobacion; no se comparte entre servicios.
- El codigo no rechaza el valor antiguo definido a mano: queda como cambio aparte, sin decidir.
- Revisado por el planner sobre `3582924`; pendiente de la verificacion de claude.
