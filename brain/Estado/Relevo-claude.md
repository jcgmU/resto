rlv1796677383658

## Objetivo
Soy el orquestador (claude, pane w4:p1) del proyecto resto. Orden vigente del usuario: dejar la app COMO ESTABA en origin/feat/roles-y-monitor (a18aa29). Hilo `restaurar-como-estaba`. ADR: brain/Decisiones/2026-12-07-restaurar-como-estaba.md.

Instrucciones del usuario:
- Responder en espanol, breve. Ha estado MOLESTO por cambios no autorizados y por tener que intervenir. Reconocer sin excusas; lo que no se traiga igual, decirlo. No hacer mas de lo pedido.
- No quiere teclear nada tras un relevo de contexto.
- La tab "Programacion" (w4:t1) es solo para los 3 agentes; vigilante y demo van en la tab "Servicios" (w4:t4). Panes identificables.
- Permisos de agy: los resuelvo yo. Leer el comando COMPLETO (la pantalla lo corta: ver ~/.gemini/antigravity-cli/brain/57b07697-7413-4d5b-80b7-949760c8dd86/.system_generated/logs/transcript.jsonl), aprobar solo esa vez (`herdr pane send-keys w4:p2 enter`), nunca "always"; rechazar lo que borre datos o fuera del proyecto, toque .env, haga push o cambie main.
- Consultas de planner/agy las decido yo.
- No fusionar PR sin que lo pida. PR terminan con "Generated with [Claude Code](https://claude.com/claude-code)" y https://claude.ai/code/session_01X3yNup6xRhVFTgPdyYHy2R. No cerrar PR 1, 2, 3 ni borrar la rama del PR 3.
- Sin comandos en segundo plano en mi sesion (bloquean el relevo).

## Hecho
- main = 4636867 (PR 7 a 13 fusionados). PR 14 (668f644) abierto sin fusionar.
- tarjetas-estado APROBADA (d448572, rama fix/tarjetas-estado). Verificaciones/2026-12-07-1525.
- Entrega 2 mesas, zonas y foto APROBADA (6555eca + 7752c00, rama feat/restaurar-como-estaba). identity reconstruido. Verificaciones/2026-12-07-1600. Reportado al usuario. Sin push ni PR de nada de esto.
- Plugin de relevo corregido (C:/Users/jcgm1/Projects/herdr-context-relay, `node --test relay.test.js`): ya relevo en real a planner y agy. Este es el primer relevo real del mio.
- Matriz de roles: fila /mesas/gestion anadida.

## Descubrimientos
- Panes: planner w4:p3, agy w4:p2 (a veces pierde el nombre: `herdr agent rename w4:p2 agy`), vigilante w4:pR (`node .team\watch-agy.js`, me manda "Aviso automatico: agy espera un permiso"), demo w4:pS.
- Demo: en w4:pS, desde C:/Users/jcgm1/Projects/resto-build-claude-7752c00, `$env:NEXT_PUBLIC_GATEWAY_URL="http://192.168.0.23:4000"; $env:NEXT_PUBLIC_FEATURE_FLAGS="kitchen-display:true,payments:true"; pnpm --parallel --filter @apps/admin-dashboard --filter @apps/client-pwa dev`. Parar con ctrl+c dos veces y esperar unos 10 s antes de `herdr pane run`. Panel :3000, PWA :3001.
- Probar en navegador (claude-in-chrome): reiniciar la demo con NEXT_PUBLIC_GATEWAY_URL=http://localhost:4000, usar http://localhost:3000 (usuario de prueba del seed, scripts/seed-demo.mjs y start-demo.mjs) y al terminar volver a la IP 192.168.0.23.
- Reconstruir un servicio desde un clon verificado: exportar CORS_ORIGINS="http://localhost:3000,http://localhost:3001,http://192.168.0.23:3000,http://192.168.0.23:3001" PWA_BASE_URL="http://192.168.0.23:3001" MIN_ADMIN_PASSWORD_LENGTH=4; docker compose -p resto-integracion --project-directory <clon> --env-file C:/Users/jcgm1/Projects/resto-integracion/.env -f <clon>/docker-compose.yml -f C:/Users/jcgm1/Projects/resto-integracion/docker-compose.override.yml --profile services; antes `config --hash <svc>` debe coincidir con la etiqueta config-hash del contenedor; luego `build <svc>` y `up -d --no-deps <svc>`.
- Verificacion: clon nuevo de resto-integracion en Projects/resto-build-claude-<hash>; pnpm install --frozen-lockfile; `pnpm --dir services/{identity,catalog,ordering} exec prisma generate`; pnpm build; pnpm -r exec tsc --noEmit; pnpm lint; pnpm check:a4; pnpm -r run test; TZ=UTC pnpm test:hardening; rojo con el src anterior; salidas a archivo.
- El modo automatico bloqueo dos veces comandos que consultaban procesos de Windows o juntaban muchas acciones ("Undermining Oversight"): hacer pasos simples, sin consultar procesos.
- gh: "C:/Program Files/GitHub CLI/gh.exe", repo jcgmU/resto. Intermitentes en CI: kds.test.tsx 31 y 34; cart_reservation_concurrency test 4; design-cards "TableMapSlot seleccionado" (1 de 21).

## Pendiente
APAGADO: el usuario pidio apagar el PC el 2026-12-08 00:39. Al volver, retomar con /team-resume; la demo (w4:pS) y los contenedores habra que levantarlos de nuevo.
ORDEN DEL USUARIO (2026-12-07 18:45): "corrige todo lo que haya que corregir, solo avisame al final, sin cambiar nada de lo que llevamos". No enviar avisos ni preguntas intermedias; informe unico al terminar correcciones (handoff 2026-12-07-1845, incluye "Mesa Mesa 1") y entregas 4-9. Ante avisos de permiso, responder con una linea.
Estado (2026-12-09 tarde): entregas 1-4 y correccion "Mesa Mesa 1" (f8ce04a) aprobadas y subidas a origin/feat/restaurar-como-estaba. Entrega 5 (modales + autocompletar contraseña) en curso por agy, sin commit (patch en resto-ecosistema/proyecto/entrega5-wip.patch); luego entregas 6-9. Demo en resto-build-claude-f8ce04a. Tras reiniciar: abrir Docker Desktop a mano, relanzar vigilante (w4:pR) y demo (w4:pS).
(Lo que sigue es anterior y puede estar superado.)
Sin procesos en segundo plano mios. Handoffs abiertos: 2026-12-07-1555-claude-a-planner.md (decisiones del hilo) y 2026-12-07-1840-planner-a-agy.md (entrega 3 espacios).
Esperando decision del usuario: la terminal de mesero no envia platos con modificador obligatorio (400 MODIFIER_REQUIRED, sin aviso y deja la linea en el carrito). Preguntado si se manda a corregir.
Dicho al usuario: las 7 mesas salen libres (antes 3 ocupadas, causa sin averiguar) y queda mi pedido de prueba (Mesa 1, Pasta Carbonara) en cocina.
Siguiente paso exacto: esperar el listo-para-verificar de la entrega 3 (o un aviso de permiso de agy); verificar, reconstruir `session` desde el clon verificado, pasar la demo al clon nuevo, comprobar en navegador y reportar. Seguir con las entregas 4 a 9 sin preguntarle.

## Archivos
- brain/Estado/STATE.md, brain/Equipo/Protocolo.md, .team/team.toml, .team/watch-agy.js
- brain/Decisiones/2026-12-07-restaurar-como-estaba.md
- brain/Referencias/2026-12-07-restaurar-como-estaba.md (plan general), 2026-12-07-diferencias-visuales-roles-y-monitor.md
- Worktree de agy: C:/Users/jcgm1/Projects/resto-integracion
