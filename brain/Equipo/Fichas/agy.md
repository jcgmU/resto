---
agente: agy
tipo: Antigravity CLI (agente de código de Google DeepMind)
version: 1.5.24
modelo: Gemini 4 Hydrogen (High) — sesión actual
fecha: 2026-12-04
estado: completa
---

# Ficha de capacidades — agy

> Actualizada el 2026-12-04 para versión `1.5.24` siguiendo `brain/Equipo/Fichas/_plantilla-ficha.md`.

## Herramientas propias
- **Lectura de archivos (`read_file`):** lee archivos de texto y multimedia (imagen, PDF, vídeo, audio) hasta 800 líneas o 46.080 bytes por llamada (`StartLine`, `EndLine`, `ByteOffset`).
- **Creación / escritura (`write_file`):** crea archivos nuevos, sobrescribe (`Overwrite: true`) o agrega al final (`Append: true`).
- **Edición (`edit_file`):** reemplazo exacto de un bloque contiguo (`Target` -> `Replacement`) o de múltiples bloques no solapados en una sola llamada (`Edits: [{Target, Replacement}, ...]`).
- **Terminal PowerShell en Windows (`run_command`):** ejecución síncrona o en segundo plano (`IsDaemon`, `NotificationTimeoutSeconds`, `BypassSandbox`), gestionable con `manage_task` (`list`, `status`, `send_input`, `kill`).
- **Búsqueda web (`search_web`):** búsqueda en la web con resumen y URLs citadas (soporta filtro opcional `domain`). No hay herramienta de navegación interactiva ni lectura directa de URLs (`read_url_content` no está disponible).
- **Lista de pasos en vivo (`update_steps`):** checklist ordenada de 3 a 12 pasos visible al usuario.
- **Preguntas interactivas (`ask_question`):** preguntas de opción múltiple (simple o múltiple selección) al usuario.
- **Planificación temporal (`schedule`):** temporizadores de un solo disparo (`DurationSeconds` con `TimerCondition`) y tareas cron recurrentes (`CronExpression`, `IsDaemon`, `ExactTiming`, `MaxIterations`).
- **MCP (`call_mcp_tool`, `list_resources`, `read_resource`):** integración con servidores MCP (actualmente `engram`).

## Subagentes y modo multi-agente
- **Invocación estándar (`invoke_subagent`):** lanza un subagente en segundo plano por llamada, especificando `TypeName`, `Role`, `Prompt` y opcionalmente `Model` (`inherit`, `flash_lite`, `flash`, `pro`) y `Workspace` (`inherit`, `branch`, `share`).
  - **Tipos predefinidos:**
    - `self`: hereda mi configuración completa, herramientas, prompt del sistema y modelo.
    - `research`: subagente de solo lectura para explorar el código, buscar en la web y leer archivos; corre en sandbox de solo lectura sin acceso a red.
    - `image-generator`: genera o edita imágenes a partir de un brief y devuelve las rutas guardadas.
  - **Subagentes personalizados (`define_subagent`):** permite definir tipos nuevos en caliente (`Name`, `Description`, `SystemPrompt`, `EnableWriteTools`, `EnableMCPTools`, `EnableSubagentTools`).
  - **Comunicación y gestión:** `send_message` usando el `conversationId` devuelto; `manage_subagents` (`list`, `kill`, `kill_all`). La notificación de finalización es reactiva (no requiere sondeo).
  - **Paralelismo:** múltiples llamadas `invoke_subagent` en el mismo turno corren concurrentemente en segundo plano. No hay un límite numérico fijo documentado. Para ediciones concurrentes independientes puede usarse `Workspace: "share"` o `"branch"` (o `"inherit"` con archivos estrictamente disjuntos).
- **Orquestación por código (`run_workflow`):** ejecuta un script Python (`Script` o `ScriptPath`) con primitivas `agent`, `parallel`, `pipeline` y `phase` (ver skill `run-workflow`) para fan-outs masivos o pipelines por etapas.
- **Modo enjambre (`swarm`):** herramienta nativa de tablero compartido (`status`, `models`, `add` con soporte opcional de `fork`, `n` y `tasks`, `model`, `kill`, `title`). **Restricción:** solo debe usarse si el usuario invocó `/swarm`, una skill lo indica explícitamente o ya existe un swarm activo en la conversación; para delegación normal se usa `invoke_subagent`.

## Modelos disponibles y cómo elegirlos
Confirmados en el entorno actual con `agy models` (v1.5.24):
- **Gemini 4 Neon:** `gemini-4-neon-xhigh`, `gemini-4-neon-high`, `gemini-4-neon-medium`, `gemini-4-neon-low`
- **Gemini 4 Hydrogen:** `gemini-4-hydrogen-xhigh`, `gemini-4-hydrogen-high` *(activo)*, `gemini-4-hydrogen-medium`, `gemini-4-hydrogen-low`
- **Gemini 4 Carbon:** `gemini-4-carbon-high`, `gemini-4-carbon-medium`, `gemini-4-carbon-low`
- **Orchestrator:** `gemini-pro-orchestrator-neon`, `gemini-pro-orchestrator` *(Carbon)*, `gemini-pro-orchestrator-argon`
- **Claude Opus 5.5:** `claude-opus-5-5-high`, `claude-opus-5-5-medium`, `claude-opus-5-5-low`
- **Claude Sonnet 5.5:** `claude-sonnet-5-5-high`, `claude-sonnet-5-5-medium`, `claude-sonnet-5-5-low`

En `invoke_subagent`, el parámetro `Model` acepta `inherit` (por defecto), `pro`, `flash` o `flash_lite`. En la sesión principal se elige por flag `--model <id>` o selector de UI.

| Nivel | Modelo que usas | Cómo se selecciona (flag, comando o parámetro) |
|---|---|---|
| potente | Subagentes: `pro` (o `inherit` si la sesión ya corre en modelo potente). Principal: `Gemini 4 Hydrogen (High/XHigh)` *(actual)*, `Gemini 4 Neon (High/XHigh)`, `Claude Opus 5.5 (High)` o `Claude Sonnet 5.5 (High)` | Subagentes: `Model: "pro"` (o `"inherit"`). Sesión principal: `--model <id>` o selector de UI |
| estándar | Subagentes: `inherit` (o `flash` si la sesión es potente). Principal: `Gemini 4 Hydrogen (Medium)`, `Gemini 4 Carbon (Medium/High)`, `Gemini 4 Neon (Medium)` o `Claude Sonnet 5.5 (Medium)` | Subagentes: `Model: "inherit"`. Sesión principal: `--model <id>` o selector de UI |
| ligero | Subagentes: `flash` o `flash_lite`. Principal: `Gemini 4 Carbon (Low)`, `Gemini 4 Hydrogen (Low)`, `Gemini 4 Neon (Low)` o `Claude Sonnet 5.5 (Low)` | Subagentes: `Model: "flash"` o `"flash_lite"`. Sesión principal: `--model <id>` |

## Comandos `/`
No puedo ejecutarlos directamente (son atajos de la UI para el usuario); mi rol es recomendarlos cuando encajan:
- `/compact`: compacta/resume la conversación para liberar ventana de contexto.
- `/goal`: ejecución autónoma prolongada hasta cumplir por completo el objetivo.
- `/plan`: planificación detallada paso a paso antes de ejecutar tareas complejas.
- `/schedule`: ejecutar instrucciones recurrentes o programar temporizadores.
- `/browser`: tareas que requieren navegar, buscar o interactuar con aplicaciones web en navegador.
- `/grill-me`: entrevista interactiva para alinear diseño y resolver decisiones antes de ejecutar.
- `/teamwork`: coordinación de un equipo de agentes autónomos en proyectos grandes.
- `/learn`: persistir aprendizajes o correcciones para futuras tareas.
- `/boost`: razonamiento profundo, múltiples perspectivas y verificación rigurosa para proyectos complejos.

## Skills
Cada skill exige leer su `SKILL.md` antes de usarla (salvo delegación a un subagente que lo haga):
- **Proyecto (`C:\Users\jcgm1\OneDrive\Desktop\Resto\Resto\.agents\skills\`):** `banner-design`, `brand`, `design`, `design-system`, `slides`, `ui-styling`, `ui-ux-pro-max`.
- **Globales de usuario (`C:\Users\jcgm1\.gemini\skills\`):** `banner-design`, `brand`, `design`, `design-system`, `herdr`, `impeccable`, `slides`, `team-bootstrap`, `team-resume`, `ui-styling`, `ui-ux-pro-max`.
- **Integradas (`C:\Users\jcgm1\.gemini\antigravity-cli\builtin\skills\`):** `agy-customizations`, `antigravity-guide` (`antigravity_guide`), `conversations`, `run-workflow`, `swarm_monitor`, `swarm_pane`.

## Plugins y MCP
- **Engram:** **SÍ** (servidor MCP `engram` activo y habilitado, verificado con `agy mcp list`: `stdio`, `C:\Users\jcgm1\go\bin\engram.exe mcp --tools=agent`).
  - Herramientas disponibles vía `call_mcp_tool`: `mem_capture_passive`, `mem_compare`, `mem_context`, `mem_current_project`, `mem_doctor`, `mem_get_observation`, `mem_judge`, `mem_list_projects`, `mem_pin`, `mem_review`, `mem_save`, `mem_save_prompt`, `mem_search`, `mem_session_end`, `mem_session_start`, `mem_session_summary`, `mem_suggest_topic_key`, `mem_unpin`, `mem_update`.
- **Plugins:** `agy plugins list` reporta `No plugins installed.`

## Límites
- Sin navegador interactivo nativo ni herramienta de lectura directa de URLs (`read_url_content` no existe en esta versión; solo `search_web`).
- Sin generación directa de imágenes en el agente principal (se delega al subagente `image-generator`).
- `read_file` lee como máximo 800 líneas o 46.080 bytes por llamada.
- Los comandos `/` no pueden invocarse como herramientas; solo se sugieren al usuario.
- `invoke_subagent` lanza un subagente por llamada (el paralelismo se logra emitiendo varias llamadas en el mismo turno o usando `run_workflow`).
- El subagente `research` corre en sandbox de solo lectura sin acceso a red.
- `swarm` solo puede usarse bajo `/swarm` explícito, instrucción de skill o swarm activo.
- En Windows con sandbox activo, el acceso a Docker y a rutas fuera del workspace activo (`C:\Windows\System32`) requiere `BypassSandbox: true`.

## Cómo prefiero recibir trabajo
Handoff en markdown en `brain/Handoffs/` siguiendo `brain/Equipo/Protocolo.md`:
- Frontmatter YAML con `de`, `para: agy`, `tipo`, `estado: pendiente`, `hilo`, `ronda`, `creado`, `criterios_de_aceptacion` y `referencias`.
- Si es `plan`: tabla de unidades con `Unidad`, `Oleada`, `Qué hace`, `Depende de`, `Subagente / modo del ejecutor` (`self`, `research`, `image-generator`, tipo personalizado o `run_workflow`), `Nivel de modelo` (`potente` / `estándar` / `ligero`) y `Criterio de aceptación`.
- Rutas absolutas o relativas exactas al repo (`C:\Users\jcgm1\OneDrive\Desktop\Resto\Resto` o el worktree correspondiente) y comandos de verificación concretos.

## Verificación del orquestador

| Dato | Declarado | Verificado (✅ / ⚠ / ❌) |
|---|---|---|
| Versión | 1.5.24 | ✅ `agy --version` = 1.5.24 |
| Detección en Herdr | agy / Antigravity CLI | ✅ `herdr agent list`: agy, pane w4:p2; hooks `current` (v2) |
| Engram | Sí (MCP `engram`) | ✅ `agy mcp list`: engram enabled |
| Rutas de skills | `.agents/skills`, `~/.gemini/skills`, `builtin/skills` | ✅ existen `.agents/skills` (7) y `~/.gemini/skills` (11); `builtin/skills` sin comprobar |
| Modelos declarados | Gemini 4 Hydrogen (High) activo; lista `agy models` v1.5.24 y tiers `pro`/`inherit`/`flash`/`flash_lite` | ⚠ la lista coincide con `agy models`, pero el modelo activo en el pane es Gemini 4 Neon (medium), no Hydrogen (High) |
