# Menos contexto al retomar

- **Fecha:** 2026-12-04
- **Estado:** Aprobada por el usuario ("haz los tres puntos... para todos los agentes").

## Problema
El orquestador gastaba unos 160.000 tokens antes de empezar a trabajar: 73.000 de arranque y 88.000 de retomar.

## Decisión
1. Las notas viejas de `STATE.md` pasan a `brain/Estado/Historial.md`. `STATE.md` conserva solo el bloque de estado.
2. Cada agente lee lo justo (sección "Contexto: leer lo justo" del Protocolo). `team-resume` ya no lee chequeos, fichas ni ADR al retomar.
3. En Resto, `.claude/settings.local.json` (ignorado por git) lleva `disableClaudeAiConnectors: true` y `sales@synced: false`.

## Sin decidir
Desactivar también los conectores de claude.ai en la configuración global de Claude Code, que es la que usa el orquestador (arranca en `C:\Windows\System32`). Preguntado al usuario; sin respuesta.

## Cómo revertir
Borrar esas dos claves de `.claude/settings.local.json`. El historial está completo en `Historial.md`.
