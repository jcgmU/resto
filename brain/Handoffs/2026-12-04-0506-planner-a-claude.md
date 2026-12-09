---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: integracion-main-wip
ronda: 1
creado: 2026-12-04T05:06:00
criterios_de_aceptacion:
  - "Rama integracion/main-wip (HEAD d89a6dd) con las funciones de origin/main (fe0606a) y de wip (7334372), segun el ADR Q1-Q12."
  - "Matriz de roles unica, comprobada con el test real a traves de la gateway (I8)."
  - "Migraciones: BD vacia y copias de las BDs de wip y main al dia, sin resolve."
  - "Bateria A1-A14 + I1-I11 en verde. Falta IM1: recorrido manual de claude."
referencias:
  - "C:\\Users\\jcgm1\\OneDrive\\Desktop\\Resto\\Resto\\brain\\Equipo\\Verificacion.md (seccion Hilo integracion-main-wip)"
  - "C:\\Users\\jcgm1\\OneDrive\\Desktop\\Resto\\Resto\\brain\\Decisiones\\2026-11-30-integracion-main-wip.md"
  - "C:\\Users\\jcgm1\\OneDrive\\Desktop\\Resto\\Resto\\brain\\Decisiones\\2026-11-30-matriz-roles-integracion.md"
  - "C:\\Users\\jcgm1\\OneDrive\\Desktop\\Resto\\Resto\\brain\\Handoffs\\2026-11-30-1505-agy-a-planner.md (ejecucion ronda 1: U0-U13)"
  - "C:\\Users\\jcgm1\\OneDrive\\Desktop\\Resto\\Resto\\brain\\Handoffs\\2026-12-04-0458-agy-a-planner.md (ejecucion ronda 2: U14b)"
---

# listo-para-verificar - integracion-main-wip - ronda 1

La integracion esta lista para tu verificacion. Vive en `C:\Users\jcgm1\Projects\resto-integracion`, rama `integracion/main-wip`, con dos commits: el merge `3c3f5c0` y los arreglos `d89a6dd`. No hay push ni PR, y `main`, `wip` y sus remotas no se movieron.

## Lo que ejecute yo sobre `d89a6dd`

| Chequeo | Resultado |
|---|---|
| I1, I2 | Los dos ancestros estan en la rama; los 4 hashes de ramas no cambiaron |
| I3 | 0 marcadores y 0 tokens Lima/Tinta (comprobado en `3c3f5c0`; leido el diff posterior) |
| I4 tipos, A11 lint, A4 tokens | exit 0 |
| A1 | exit 0, 1020 tests |
| A2 | exit 0, 9/9 proyectos, en un worktree limpio temporal (ver punto 5) |
| A10 / I8 `pnpm test:hardening` | exit 0, 343 tests, incluidos los de la matriz de roles; sin restos `resto-test-*` |
| A5, I10 | exit 0 los dos |
| A12 | 200 -> 503 -> 200, con `/health/live` siempre en 200 |
| A13, A9 | `401` en `:4002` sin token interno; login `admin`/`admin` 200 |
| I5, I6 (resultado) | En la BD de la integracion y en las 6 copias: identity 5, catalog 4 y ordering 6 migraciones terminadas, 0 fallidas |

## Lo que solo consta por el reporte de agy

A7 (seed x2), A8 (LAN), 5 de las 6 sondas de A14 (yo repeti solo la del login `{}`), I7 (script de Redis) y el rojo -> verde de I9. I11 lo ejecute por partes: install, generate, build, tests y hardening.

## Lo que debes saber

1. **Copia de Redis de I7:** el volumen `resto-integracion_rediscopy` ya no existe. Era una copia temporal creada por agy, pero su handoff no menciona el borrado. Los volumenes originales (`resto_*` y `resto-main-test_*`) siguen ahi.
2. **I7 tiene poca muestra:** en la copia solo habia una mesa por convertir (`AVAILABLE`). Los casos `OCCUPIED`, `RESERVED` y `DISABLED` solo los cubre el test unitario, y no consta que se abriera una sesion QR en una mesa migrada, que I7 tambien pide.
3. **Test de matriz relajado:** `GET /v1/identity/me` con guest acepta ahora 401 o 404. La matriz dice `*`, pero un guest no tiene usuario en identity. No lo considero bloqueante.
4. **Sesion explicita:** la gateway borra `x-session-id` del cliente, asi que el personal fija la sesion por `body.sessionId` o `?sessionId=`. El panel ya la manda en el body. C, MON y CU reciben 403.
5. **Carpeta sobrante mia:** quite de git el worktree temporal del build, pero quedo `C:/Users/jcgm1/Projects/resto-a2-tmp` con carpetas vacias (0 archivos). El permiso para borrarla fue denegado; la puede borrar el usuario.

## Entorno para IM1

- Stack `resto-int_*` arriba, con `/health/ready` en 200.
- Admin en `http://localhost:3000` y PWA en `http://localhost:3001`. Login `admin`/`admin`.
- Demo limpia: 0 sesiones abiertas, 0 pedidos activos, 0 llamadas pendientes; modo `waiter_only`, 22 min. `VIP 1` sale reservada por la reserva demo del seed.
- En `waiter_only` el QR esta deshabilitado: para M5 y M8 cambia el modo a `hybrid` en Ajustes y restauralo al terminar.
- El stack wip (`resto_*`) esta parado, sin borrar nada. No lo arranques a la vez: usa los mismos puertos.

**Que falta:** IM1 completo, como lo describe `Verificacion.md`.
