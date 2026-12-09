---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: jwt-secret-por-defecto
ronda: 1
creado: 2026-12-04T09:50:18
criterios_de_aceptacion:
  - "Ningun secreto JWT por defecto fijo en codigo ni en docker-compose.yml: fuera de tests, sin JWT_SECRET el servicio falla al arrancar con un mensaje claro"
  - "El arranque local documentado sigue funcionando y los tests y la CI siguen en verde"
  - "A1, A2, A4, A11 e I4 en verde"
  - "Commits solo en local, en integracion/main-wip"
referencias:
  - "docker-compose.yml:50,70,92,119,138"
  - "services/gateway/src/config/index.ts:7"
  - "services/identity/src/infrastructure/security/JwtTokenIssuer.ts:9"
  - "services/ordering/src/config/index.ts:21"
  - "services/ordering/src/infrastructure/realtime/SocketIoRealtimeEmitter.ts:17"
  - "services/session/src/config/index.ts:8"
---

# objetivo - jwt-secret-por-defecto - ronda 1

El repositorio es publico y hay un secreto JWT por defecto en el codigo: un despliegue sin JWT_SECRET permitiria falsificar tokens.

**Limites (incluyelos en el plan para agy):** sin push ni PR; sin tocar main ni wip; sin leer ni cambiar archivos .env (tampoco los de ejemplo si el filtro los bloquea); sin borrar fuera del worktree; sin cambiar configuracion ni hooks de agentes. Si algo exige una decision del usuario, envia un bloqueo.
