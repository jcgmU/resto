# Protocolo del equipo — resto

> Generado el 2026-10-11 con team-bootstrap. Es la fuente de verdad del trabajo en equipo: todo agente lo lee al empezar cada sesión.

## Roles

| Rol | Agente (nombre en Herdr) | Tipo |
|---|---|---|
| Orquestador | claude | claude |
| Planificador | kimi | kimi |
| Ejecutor | agy | agy |

- **Orquestador:** recibe los objetivos del usuario, coordina, verifica de verdad y reporta al usuario. **No corrige código:** devuelve hallazgos al planificador.
- **Planificador:** convierte objetivos en planes con criterios de aceptación verificables, revisa de verdad el trabajo del ejecutor antes de pasarlo a verificación y mantiene `brain/Equipo/Verificacion.md`.
- **Ejecutor:** implementa exactamente el plan (con TDD cuando aplique) y reporta qué hizo y cómo verificarlo.

## Trabajo multi-agente (obligatorio)

Nadie trabaja solo si su ficha muestra subagentes o un modo multi-agente: los usa. Antes de asignar trabajo, lee solo la ficha del agente que lo va a recibir.

- **Planificador**
  - Usa **su** sistema multi-agente para investigar y planificar en paralelo: explorar el código, comparar opciones, revisar riesgos.
  - Diseña el plan **para que lo ejecuten en paralelo los subagentes del ejecutor**, no para que lo haga una sola instancia:
    - divide el trabajo en **unidades** independientes, con dependencias explícitas;
    - agrupa en **oleadas** las unidades que pueden correr al mismo tiempo;
    - en cada unidad indica qué subagente o modo del ejecutor la hace (con el nombre exacto que figura en su ficha) y el **nivel de modelo** que corresponde (ver abajo).
- **Ejecutor**
  - Ejecuta el plan con **su** sistema multi-agente, respetando las asignaciones: lanza en paralelo las unidades de cada oleada y pasa a la siguiente oleada cuando termina la anterior.
  - Integra los resultados, corre los tests de conjunto y reporta el resultado **por unidad**.
  - Si una asignación no es posible con sus capacidades reales, lo dice en el handoff `ejecucion`. No la cambia en silencio.
- **Orquestador:** reparte la verificación entre sus subagentes cuando hay varios chequeos independientes.

### Niveles de modelo

| Nivel | Para qué | Ejemplos |
|---|---|---|
| **potente** | lo que exige razonar a fondo | arquitectura, diseño, depuración difícil, cambios que cruzan módulos, seguridad, planificación |
| **estándar** | implementación normal con un plan claro | funciones, endpoints, componentes, tests |
| **ligero** | tareas mecánicas | renombres, formato, boilerplate, búsquedas, documentación simple |

- Cada agente traduce el nivel a sus modelos reales según su ficha (sección "Modelos disponibles y cómo elegirlos").
- Si una unidad falla con un nivel, en la ronda siguiente se le asigna el nivel superior.
- No uses el nivel potente para tareas ligeras: es lento y caro sin ganar nada.

## Ciclo

1. El orquestador abre un hilo con un handoff `objetivo` al planificador.
2. El planificador envía un `plan` al ejecutor.
3. El ejecutor implementa y envía `ejecucion` al planificador.
4. El planificador revisa de verdad (corre tests y build, lee el diff). Si no cumple: nuevo `plan` (ronda + 1). Si cumple: `listo-para-verificar` al orquestador.
5. El orquestador verifica (sección Verificación). Si falla: `hallazgos` al planificador. Si pasa: `aprobado` al usuario y reporte.
6. **Límite de rechazos:** cuando un hilo llega a su 3er `hallazgos`, en lugar de enviarlo el orquestador crea un `bloqueo` con `para: usuario`, se lo presenta al usuario y el hilo queda en pausa.

## Contexto: leer lo justo (todos)

Regla del usuario (2026-12-04): el contexto se llenaba antes de empezar a trabajar.

- **Al retomar, lee solo:** este Protocolo, tu `brain/Estado/Relevo-<nombre>.md`, `STATE.md` y tus handoffs abiertos.
- **Solo cuando la tarea lo pida:** la sección de tu hilo en `Verificacion.md`, la ficha del agente al que vas a asignar trabajo, y los ADR o handoffs cerrados que cite tu handoff.
- **`Historial.md`:** no se lee entero. Búscalo con grep.
- **Salidas largas** (tests, builds, logs): mándalas a un archivo y lee solo el resumen y los errores.
- **engram:** `mem_context` con `compact: true`.

## Handoffs (traspasos de trabajo)

Todo traspaso de trabajo es un **archivo**. Nada se pasa solo por texto en la terminal.

**Archivo:** `brain/Handoffs/yyyy-MM-dd-HHmm-<de>-a-<para>.md`. Si ya existe, agrega `-2`, `-3`, etc.

```
---
de: <tu nombre en Herdr>
para: <destinatario | usuario>
tipo: objetivo | plan | ejecucion | listo-para-verificar | hallazgos | aprobado | bloqueo
estado: pendiente
hilo: <slug estable del tema, ej. login-form>
ronda: <1 + cuántos handoffs previos hay del mismo hilo y tipo>
creado: <yyyy-MM-ddTHH:mm:ss>
criterios_de_aceptacion:
  - "..."
referencias:
  - "rutas o archivos relevantes"
---

# <tipo> - <hilo> - ronda <n>

Qué se pide o qué se hizo, archivos tocados, cómo verificarlo y, si quieres que el destinatario use sus subagentes o su modo multi-agente, la capacidad exacta tal como figura en su ficha.
```

**Un handoff de tipo `plan` incluye siempre la tabla de unidades:**

| Unidad | Oleada | Qué hace | Depende de | Subagente / modo del ejecutor | Nivel de modelo | Criterio de aceptación |
|---|---|---|---|---|---|---|
| U1 | 1 | … | — | <nombre exacto de su ficha> | estándar | … |

**Un handoff de tipo `ejecucion` responde con la misma tabla:** estado de cada unidad, el modelo que se usó realmente y la evidencia.

**Enviar:**
1. Escribe el archivo.
2. Avisa al destinatario:
   ```
   herdr agent prompt <para> "Nuevo handoff para ti: <ruta del archivo> - leelo completo y actua segun brain/Equipo/Protocolo.md" --wait --until working --until done --until blocked --timeout 15000
   ```
   El texto no puede llevar comillas dobles dentro.
3. Si el comando funcionó, cambia `estado:` a `en-curso` y actualiza `turno` en `STATE.md`.
4. Si falló, reintenta **una vez**. Si vuelve a fallar, cambia `estado:` a `no-entregado` y avisa al orquestador o al usuario.
5. Los handoffs con `para: usuario` no se envían por Herdr: el orquestador se los presenta al usuario.

**Recibir:** lee el handoff completo, haz el trabajo, cambia su `estado:` a `hecho` y responde con tu propio handoff.

**Cierre inmediato (regla del usuario, 2026-11-30):** en cuanto un punto sale bien, se cierra en ese mismo momento; no se deja para el final del hilo ni para otra sesión.
- **Handoff recibido:** pasa a `hecho` en el mismo paso en que envías tu respuesta.
- **Handoffs `para: usuario`** (`bloqueo`, `aprobado`): el orquestador los pasa a `hecho` apenas el usuario responde o recibe el reporte.
- **Unidades de un plan:** el ejecutor marca cada unidad como hecha en su handoff `ejecucion` en cuanto pasa su criterio de aceptación, no al final de la oleada.
- **Hilo cerrado:** cuando el orquestador aprueba, ningún handoff de ese hilo puede quedar en `pendiente`, `en-curso` o `no-entregado`. El orquestador lo comprueba con `grep -lE "^estado: *(pendiente|en-curso|no-entregado)" brain/Handoffs/*.md` antes de reportar el cierre.
- Si algo falla, el punto sigue abierto: solo se cierra lo que salió bien.

## Verificación (orquestador)

- `brain/Equipo/Verificacion.md` contiene la lista de chequeos (comandos con su resultado esperado y pruebas manuales). La mantiene el planificador una vez decidido el stack.
- El orquestador ejecuta **él mismo** cada chequeo. Nunca da por bueno el reporte de otro agente sin comprobarlo. Las pruebas manuales, por ejemplo una UI, se hacen de verdad.
- El resultado se guarda en `brain/Verificaciones/yyyy-MM-dd-HHmm-verificacion.md`: tabla de chequeos (PASA / FALLA / MANUAL) más la evidencia.
- Si no hay chequeos definidos, el orquestador envía `hallazgos` al planificador pidiéndole que los defina.

## Checkpoint (todos)

Antes de cerrar sesión, y el orquestador cada vez que cambia el turno:

1. Actualiza el bloque de `brain/Estado/STATE.md`: fase, ronda, turno, siguiente paso, fecha. Cada campo, en una o dos frases. Las notas de sesión no van ahí: añádelas al final de `brain/Estado/Historial.md` sin leer el archivo.
2. Guarda el resumen de sesión en engram con el proyecto `resto`, con estas secciones: Goal, Discoveries, Accomplished, Next Steps, Relevant Files. Si falla, pon `engram_pendiente: si` en `STATE.md`.
3. **Solo el orquestador:** actualiza `last_session_id` de cada rol en `.team/team.toml` con el `agent_session` que muestra `herdr agent list`.

## Relevo de contexto (automático)

Plugin de Herdr `C:\Users\jcgm1\Projects\herdr-context-relay`. Cuando un agente termina su tarea con el contexto al 70% o más, le pide un relevo, lo guarda en engram, lo comprueba y solo entonces libera el contexto.

- **El relevo** queda en `brain/Estado/Relevo-<nombre>.md`. **Todo agente lee el suyo al retomar**, después de este Protocolo.
- **planner:** `/clear` automático y retoma solo. **agy:** `/compact` automático, para no perder sus procesos en segundo plano. **claude (orquestador):** `/clear` y `/team-resume <ruta del proyecto>` automaticos (pedido del usuario, 2026-12-04).
- Si el agente tiene la pantalla cambiando, un proceso en segundo plano (planner, claude) o texto a medio escribir, no se toca. Un handoff abierto ya no lo frena (2026-12-07: asi se llenaban planner y agy).
- La instruccion de retomar la manda el propio script al panel (no al nombre, que `/clear` borra un momento). Tests: `node --test relay.test.js` en la carpeta del plugin.

## Reglas

- **Memoria engram:** usa siempre el proyecto `resto`.
- **Decisiones importantes:** un ADR en `brain/Decisiones/`.
- **Proyecto sin stack definido:** el primer hilo es `stack`. El planificador propone 3 opciones reales por capa (frontend, backend, base de datos, colas, despliegue, IA). El orquestador las presenta al usuario, y nadie escribe código hasta que el usuario confirma. El stack elegido queda en un ADR.
- **Consultas de un agente (regla del usuario, 2026-12-04):** el planner y el ejecutor consultan al orquestador (handoff para: claude), nunca al usuario; el orquestador decide según este protocolo.
- **Diálogos de aprobación de permisos** (estado `blocked`): desde el 2026-12-07, por orden del usuario, los de agy los responde el orquestador sin consultarle. Aprueba solo esa vez (nunca "always allow" ni persistir) lo propio de la tarea; rechaza lo que borre datos o archivos fuera del proyecto, toque `.env`, haga push o cambie `main`, y pide otra vía.
- **Procesos largos del orquestador:** nunca como comando en segundo plano de su sesion (bloquea el relevo de contexto). Van en un pane propio, en la tab "Servicios" y nunca en la de los agentes (pedido del usuario, 2026-12-07): `node .teamwatch-agy.js` (avisa si agy pide permiso) y la demo. Al retomar, comprueba que el pane "vigilante permisos agy" siga vivo.
- **Permisos de agy (2026-12-04, aprobado por el usuario):** un hook (`~/.gemini/config/hooks/resto-allow.mjs`) aprueba solos los comandos de rutina si van en forma simple: `Set-Location "<worktree>"; <comando>`, sin variables, `try` ni redirecciones a archivo; para acortar la salida, `| Select-Object -Last N`. Los push, los PR, los cambios en `main` o `wip`, los `.env` y los borrados fuera del proyecto siempre preguntan al usuario. Nadie edita ese hook sin que el usuario lo pida. agy arranca en la carpeta del proyecto con `--add-dir C:\Users\jcgm1\Projects\resto-integracion`.
- **Desde Git Bash:** antepone `MSYS_NO_PATHCONV=1` si un argumento empieza con `/`.
