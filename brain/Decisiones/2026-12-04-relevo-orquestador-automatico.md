# Relevo del orquestador automatico (2026-12-04)

**Decision (usuario):** el orquestador se limpia y retoma solo: el plugin `herdr-context-relay` envia `/clear` y luego `/team-resume`, comprueba que arranque, reintenta hasta 3 veces y avisa si falla.

**Motivo:** el usuario no quiere estar pendiente del relevo, y le preocupa que tras el `/clear` se pierda el `/team-resume`.

**Donde:** `C:\Users\jcgm1\Projects\herdr-context-relay` (config.json `claude: resume`, relay.js).
