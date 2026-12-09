---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: restaurar-como-estaba
ronda: 1
creado: 2026-12-07T15:30:00
criterios_de_aceptacion:
  - "La app se ve y se usa como en origin/feat/roles-y-monitor (a18aa29): tarjetas, gestion de zonas y editor de espacios con la FOTO del mesero (no emoji), foto de perfil, ruta del plato, modales, moneda y demas pantallas"
  - "Se conservan los arreglos fusionados despues (PR 4 a 13) y el PR 14, y la seguridad actual (token interno, permisos de main)"
  - "Lista pantalla por pantalla: como estaba, como queda, comprobado en navegador"
  - "Bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "origin/feat/roles-y-monitor (a18aa29)"
  - "brain/Handoffs/2026-12-07-1440-claude-a-planner.md (tarjetas: es la primera entrega de este hilo)"
---

# objetivo - restaurar-como-estaba - ronda 1

Orden del usuario (2026-12-07): "se dano mucho del trabajo hecho, debes dejar esto como estaba", sin preguntarle nada. Sustituye el rescate por partes de recuperar-pr3 y su orden: D4 (moneda) y D5 (foto y editor al final) dejan de aplazarse.

- tarjetas-estado sigue como esta y es la primera entrega; despues, el resto, por entregas, lo mas visible antes (zonas con foto del mesero primero).
- Todo se ve en la demo (C:/Users/jcgm1/Projects/resto-integracion), acumulando entregas en una rama; deja cada entrega compilada y funcionando.
- Las dudas me las mandas a mi; yo decido. No se consulta al usuario.
- Las migraciones solo pueden anadir (columnas o tablas); no borres ni reinicies datos ni volumenes.
- Sin push ni PR. Ninguna dependencia nueva salvo las que ya usaba esa rama.
