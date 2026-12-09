---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: internal-shared-secret
ronda: 1
creado: 2026-12-04T10:45:00
criterios_de_aceptacion:
  - "Ningun INTERNAL_SHARED_SECRET con valor por defecto en codigo, docker-compose.yml ni plantillas de entorno: fuera de tests, sin la variable el servicio que la usa falla al arrancar con un mensaje claro"
  - "pnpm demo y el arranque local documentado siguen funcionando (generar el secreto si falta, como con JWT_SECRET) y la CI sigue en verde"
  - "A1, A2, A4, A11, I4, I15 y test:hardening en verde"
  - "Commits solo en local, en integracion/main-wip; sin push"
referencias:
  - "brain/Decisiones/2026-12-04-jwt-secret-obligatorio.md"
  - "brain/Handoffs/2026-12-04-1018-planner-a-claude.md"
  - "C:/Users/jcgm1/Projects/resto-integracion (HEAD 3582924)"
---

# objetivo - internal-shared-secret - ronda 1

Pedido del usuario: quitar el valor publico por defecto de INTERNAL_SHARED_SECRET, con el mismo criterio que jwt-secret-por-defecto. Revisa tambien las plantillas de entorno (fue el hueco de la ronda anterior). Postgres postgres/postgres queda fuera de este hilo.

El panel de agy es w4:p2 y vuelve a tener el nombre agy.
