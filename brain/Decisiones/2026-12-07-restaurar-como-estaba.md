# ADR: dejar la app como en la rama del PR 3

- **Fecha:** 2026-12-07. **Decide:** usuario ("debes dejar esto como estaba", sin preguntarle). Detalle P1-P6: claude.
- Referencia: origin/feat/roles-y-monitor (a18aa29). Sustituye el orden de recuperar-pr3; D4 (moneda) y D5 (foto, editor) ya no se aplazan.
- P1: vuelve /mesas/gestion y las zonas con foto del mesero (sustituye Q3). Sin gestion duplicada.
- Se mantiene: STAFF (no traer la migracion), demora visible al comensal. Fuera: KdsRail, /dev/componentes, prisma-fuera-de-git.
- Rama unica feat/restaurar-como-estaba sobre el commit de tarjetas. Migraciones solo aditivas; no borrar datos.
- Animacion de tarjetas como estaba: una vuelta de 4 s, color por estado.
- La vuelta solo se ve al entrar en la pantalla; no se repite al cambiar de estado salvo que el usuario lo pida.
- Foto del personal: la validacion se copia como en la rama (acepta URLs http(s) externas).
- La demo corre desde un clon verificado (Projects/resto-build-claude-<hash>), no desde el worktree de agy.
