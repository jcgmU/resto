# ADR: permisos de agy por lista fija

- **Fecha:** 2026-12-04
- **Estado:** Aprobado por el usuario e instalado.
- **Contexto:** agy pedía permiso todo el tiempo. En Windows, "permitir siempre" guarda el comando exacto, y agy arrancaba en `C:/Windows/System32`, fuera del proyecto.
- **Decisión:**
  1. Un hook `PreToolUse` (`~/.gemini/config/hooks/resto-allow.mjs`, registrado en `~/.gemini/config/hooks.json`) aprueba los comandos de rutina escritos de forma simple: tests, build y lint con pnpm, `git add` y `git commit -m` en ramas `integracion/`, Docker de `resto-int_*` y avisos por Herdr a planner y claude.
  2. Siempre preguntan al usuario: push, PR, cambios en `main` o `wip`, archivos `.env`, instalar programas y borrar fuera del proyecto.
  3. El resto lo decide el modo Auto de agy, como antes.
  4. Las herramientas de engram van en `permissions.allow` de `~/.gemini/antigravity-cli/settings.json`.
  5. agy arranca en la carpeta del proyecto con `--add-dir` al worktree.
- **Descartado:** `--dangerously-skip-permissions` (aprobaría también push y borrados) y que claude apruebe cada aviso.
- **Para apagarlo:** `"enabled": false` dentro de `resto-allow` en `hooks.json`.
- **Problema abierto (08:55):** agy sigue preguntando por los avisos a planner aunque el hook responde `allow`. Falta probar `permissionOverrides`.
