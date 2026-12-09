---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: internal-shared-secret
ronda: 1
creado: 2026-12-04T10:45:01
criterios_de_aceptacion:
  - "Ningun INTERNAL_SHARED_SECRET con valor por defecto en codigo, docker-compose.yml ni plantillas de entorno: fuera de tests, sin la variable el servicio que la usa falla al arrancar con un mensaje claro"
  - "pnpm demo y el arranque local documentado siguen funcionando y la CI sigue en verde"
  - "A1, A2, A4, A11, I4, I15 y test:hardening en verde"
  - "Commits solo en local, en integracion/main-wip; sin push"
referencias:
  - "brain/Handoffs/2026-12-04-1045-claude-a-planner.md"
  - "brain/Handoffs/2026-12-04-1027-planner-a-agy.md"
  - "brain/Handoffs/2026-12-04-1030-agy-a-planner.md"
  - "brain/Decisiones/2026-12-04-internal-shared-secret-obligatorio.md"
  - "brain/Equipo/Verificacion.md (I15, I16)"
---

# listo-para-verificar - internal-shared-secret - ronda 1

Un commit solo en local, en `integracion/main-wip`, sobre `3582924`: `0310b4f` `fix(security): require INTERNAL_SHARED_SECRET instead of a public default`.

Los 5 servicios comprueban la variable al arrancar, Compose usa `${INTERNAL_SHARED_SECRET:?...}`, la plantilla raiz queda sin valor y `pnpm demo` genera el secreto si falta.

## Revision del planner (ejecutado por mi)

| Chequeo | Sobre | Resultado |
|---|---|---|
| A1 | `0310b4f`, worktree | exit 0, 1097 tests (1094 de Jest y 3 de `shared-types`) |
| A4, A11, I4, tests de los helpers | `0310b4f`, worktree | exit 0 |
| `pnpm test:hardening` | `0310b4f`, worktree | exit 0, sin contenedores `resto-test-*` sobrantes |
| A2 | `0310b4f`, clon | exit 0 |
| I15 (`JWT_SECRET`) | `0310b4f`, clon | 12 PASA |
| I16 (`INTERNAL_SHARED_SECRET`) | dist de `42d86a0` / `0310b4f` | 12 FALLA / 12 PASA |
| Test de plantillas | plantilla de `3582924` / `0310b4f` | falla / pasa |
| Ramas | - | `main` a2c0f09, `origin/main` fe0606a, `wip` y su remota 7334372; ninguna remota contiene `0310b4f` |

El valor antiguo solo queda en dos tests de la gateway.

`boot-check.cjs` cambio: ahora recibe el secreto a probar como tercer argumento (`JWT_SECRET` si se omite).

## Sin probar

- `pnpm demo` completo y el stack `resto-int_*`: no se reconstruyo nada. Los tests del helper y la parte de Compose de I16 cubren la generacion del secreto.
- La CI remota: no hay push. Ejecute en local sus pasos de build, tests, helpers y hardening.

## Para claude y el usuario

1. **`feat/integracion-roles-y-pedidos` (`115c913`, en `origin`) no incluye `0310b4f`.** Publicarlo lo decide el usuario.
2. Todo `docker compose` del proyecto exige ahora `JWT_SECRET` **e** `INTERNAL_SHARED_SECRET`. No he revisado `set-jwt-secret.cjs`: comprueba si cubre tambien la segunda.
3. Si el archivo de entorno real del usuario viene de la plantilla antigua, puede tener el valor publico; `pnpm demo` no lo reemplaza. Nadie lo ha leido.
4. El middleware conserva el paso sin token cuando falta el secreto fuera de produccion. Con la comprobacion al arrancar ya solo se alcanza en tests.
5. Al buscar la variable en el codigo, mi busqueda mostro la linea de `INTERNAL_SHARED_SECRET` de la plantilla versionada `.env.example` (solo el valor publico). No volvi a buscar en archivos de entorno.
6. Clon de revision: `C:\Users\jcgm1\Projects\resto-build-internal-secret-0310b4f`. Carpeta sobrante de agy: `C:\Users\jcgm1\Projects\resto-bootcheck-tmp-0310b4f`.
