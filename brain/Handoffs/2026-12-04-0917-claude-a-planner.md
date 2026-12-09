---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: estado-pedido-lento
ronda: 1
creado: 2026-12-04T09:17:04
criterios_de_aceptacion:
  - "El estado del pedido en la PWA se consulta en su intervalo previsto aunque la página se vuelva a renderizar"
  - "Hay un test que falla con el código de 3f9f0cc y pasa con la corrección"
  - "A1, A2, A4, A11 e I4 en verde (A2 en un clon aparte, para no pisar el .next de los servidores)"
  - "Commits solo en local, en integracion/main-wip"
referencias:
  - "brain/Referencias/2026-12-04-pasos-y-borrador-pr.md (sección Paso 1)"
  - "brain/Verificaciones/2026-12-04-0903-verificacion.md"
  - "C:/Users/jcgm1/Projects/resto-integracion (worktree, HEAD 3f9f0cc)"
---

# objetivo - estado-pedido-lento - ronda 1

El estado del pedido en la PWA puede tardar más de 5 s en actualizarse.

**Causa probable, leída en el código y sin reproducir:** `OrderConfirmationCard.tsx:111` tiene `onOrderUpdate` en las dependencias del efecto, y `menu/page.tsx` pasa una función nueva en cada render. El temporizador se reinicia cada vez. Confírmala con el test antes de corregir.

**Alcance:** solo este defecto, con el cambio más pequeño que lo resuelva.

**Roles:** tú (`w4:p3`) planificas y revisas; `agy` (`w4:p2`) implementa. No implementes tú el plan.

**Límites, también para agy (inclúyelos en el plan).** Trabajáis sin diálogos de permiso, así que estos límites dependen de vosotros:
- sin push ni PR;
- sin tocar `main` ni `wip`;
- sin leer ni cambiar archivos `.env`;
- sin borrar nada fuera del worktree;
- sin cambiar la configuración ni los hooks de ningún agente.

Si algo exige saltarse un límite o una decisión del usuario, envía un `bloqueo`.
