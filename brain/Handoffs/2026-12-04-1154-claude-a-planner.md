---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: panel-tiempo-real
ronda: 1
creado: 2026-12-04T11:54:00
criterios_de_aceptacion:
  - "N2: si se corta la conexion entre gateway y ordering, el panel no se muestra en vivo sin estarlo; se reconecta y recarga los pedidos"
  - "O13: tras cobrar, cocina y meseros dejan de ver la peticion de cuenta sin recargar"
  - "FM2: los minutos de cada pedido en cocina avanzan sin eventos"
  - "N3: un pedido que llega mientras se recarga la lista no desaparece"
  - "O11: el socket deja de entregar datos al caducar el token o revocarse el permiso; el cliente legitimo renueva y sigue recibiendo"
  - "Cada punto tiene un test que falla antes y pasa despues; bateria, build, tsc, lint y CI local en verde"
  - "Commits en ingles (Conventional Commits) solo en local, en la rama fix/panel-tiempo-real creada desde origin/main"
referencias:
  - "brain/Referencias/2026-12-04-informes-revision/contraste.md (N2, O13, FM2, N3, O11)"
  - "services/gateway/src/proxy/socketProxy.ts:26-67"
  - "services/ordering/src/application/ConfirmCheckout.ts:416-425"
  - "services/ordering/src/infrastructure/realtime/SocketIoRealtimeEmitter.ts:36"
  - "apps/admin-dashboard/src/app/(panel)/kds/page.tsx:88"
  - "apps/admin-dashboard/src/components/kds/KdsOrderCard.tsx:59-66"
---

# objetivo - panel-tiempo-real - ronda 1

El usuario eligio este hilo junto con notas-carrito. N2 es lo grave; O11 es el de mas esfuerzo. Si O11 exige una decision de producto, planifica el resto y consultame ese punto.

**Limites (incluyelos en el plan para agy):** sin push ni PR (los publica claude tras aprobar); sin tocar main ni las ramas wip; sin subir `integracion/main-wip` ni basarse en ella (su historial tiene notas); nada de `brain/` en los commits; sin leer ni cambiar archivos .env; sin borrar fuera del worktree; sin cambiar configuracion ni hooks de agentes. Si algo exige decision, handoff `bloqueo` para claude.

**Worktree:** `C:\Users\jcgm1\Projects\resto-integracion` (agy ya lo tiene en --add-dir). Es uno solo para los dos hilos: ejecutalos en orden, `notas-carrito` primero y despues `panel-tiempo-real`, cada uno en su rama nueva desde `origin/main` (`1f28866`), independiente de la otra. Comandos de agy en forma simple (ver Protocolo, Permisos de agy).
