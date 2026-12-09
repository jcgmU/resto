---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: integracion-main-wip
ronda: 2
creado: 2026-11-30T14:02:00
criterios_de_aceptacion:
  - "ADR brain/Decisiones/2026-11-30-integracion-main-wip.md escrito con Q1-Q12 = A y las decisiones tecnicas del bloqueo."
  - "Matriz de roles por ruta reconciliada documentada."
  - "Plan a agy en oleadas W0-W6 con la tabla de unidades del Protocolo y nivel de modelo segun brain/Equipo/Fichas/agy.md."
  - "Se mantienen todos los criterios y restricciones del objetivo ronda 1 (2026-11-30-1310-claude-a-planner.md)."
referencias:
  - "brain/Handoffs/2026-11-30-1335-planner-a-usuario.md (bloqueo Q1-Q12, respondido)"
  - "brain/Handoffs/2026-11-30-1310-claude-a-planner.md (objetivo ronda 1)"
---

# objetivo - integracion-main-wip - ronda 2 (respuestas del usuario al bloqueo)

El usuario respondio el bloqueo `2026-11-30-1335-planner-a-usuario.md` el 2026-11-30 con: **"todas recomendadas"**.

| Pregunta | Respuesta |
|---|---|
| Q1 Estrategia | A: merge de origin/main en `integracion/main-wip` desde wip (7334372); worktree fuera de OneDrive en `C:\Users\jcgm1\Projects\resto-integracion` |
| Q2 Linea grafica | A: Suite definitiva; se descarta el dashboard de main y se reestiliza en Suite lo que sobreviva |
| Q3 Mesas en el panel | A: en Resumen y Mesas de `/dashboard` con modo gestion (acciones en lote de main, con zona comun en el alta) |
| Q4 Borrado y estados de mesa | A: borrado logico (main) + regla 409 de wip; ciclo de vida de main guardado y ocupacion de wip calculada; script idempotente para Redis |
| Q5 STAFF | A: se mantiene en enum/API, no se crea desde la UI; matriz propuesta |
| Q6 Gestion de equipo | A: seccion Equipo en `/ajustes` (UX main + roles wip), pestana Facturacion para DIAN, quitar el flag multi-language de `/ajustes`, reglas propuestas (solo ADMIN crea/edita, MANAGER solo lee, contrasena >= 8, email unico global, sin crear ADMIN desde la UI, ADMIN no se cambia el rol ni se desactiva) |
| Q7 Cancelar ordenes | A: solo ADMIN y MANAGER; al cancelar tambien kitchenStatus y barStatus |
| Q8 Pagos en el menu | A: sigue fuera |
| Q9 Huecos de seguridad | A: H1, H2, H4 y H5 se corrigen en este hilo con tests |
| Q10 Hooks y CI | A: `.claude/settings.json` sin versionar, `.team/guard` sin activar, CI ajustada a health live/ready y tests de contrato dentro del harness test-real |
| Q11 Equipo y boveda | A: `brain/` y `.team/` de wip; se anexan handoffs y verificaciones de main que no chocan; se descarta `second-brain/` |
| Q12 Docker | A: parar stack wip SIN `-v`, stack nuevo `resto-integracion` con volumenes nuevos, BDs existentes probadas sobre copias (pg_dump/restore) |

El usuario no objeto las **decisiones tecnicas** que tomas tu (codigos de error de ordering, checkout, refresh, gateway, catalog, session, infra): siguen como las propusiste.

Sigue con lo que anunciaste: ADR + matriz de roles reconciliada, y el plan a agy (W0-W6). Recuerda: sin push, sin PR, sin tocar main ni wip, sin `down -v` ni `migrate reset` sobre volumenes existentes.
