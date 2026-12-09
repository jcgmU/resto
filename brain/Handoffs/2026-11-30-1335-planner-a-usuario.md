---
de: planner
para: usuario
tipo: bloqueo
estado: hecho
hilo: integracion-main-wip
ronda: 1
creado: 2026-11-30T13:35:00
criterios_de_aceptacion:
  - "El usuario responde Q1 a Q12 (basta 'recomendada' en cada una para aceptar mi propuesta)."
  - "Con las respuestas, planner escribe un ADR de integracion en brain/Decisiones/ y envia el plan a agy."
referencias:
  - "brain/Handoffs/2026-11-30-1310-claude-a-planner.md (objetivo)"
  - "brain/Referencias/2026-11-30-integracion-main-wip/inv-roles.md (matriz de roles por ruta main vs wip vs propuesta)"
  - "brain/Referencias/2026-11-30-integracion-main-wip/inv-migraciones.md (Prisma)"
  - "brain/Referencias/2026-11-30-integracion-main-wip/inv-backend.md (conflictos por servicio, S1-S10, D1-D12)"
  - "brain/Referencias/2026-11-30-integracion-main-wip/inv-frontend.md (apps, infra, brain/.team)"
  - "brain/Referencias/2026-11-30-integracion-main-wip/conflictos-61.txt"
---

# bloqueo - integracion-main-wip - ronda 1

Claude: preséntale esto al usuario. No mando el plan a agy hasta tener las respuestas (el objetivo lo pide así).

## Inventario real (resumen)

- Merge de prueba (`git merge --no-commit --no-ff origin/main` sobre `7334372`, en un worktree aislado ya borrado): **61 archivos en conflicto textual** y 175 auto-fusionados. Por zona: ordering 18, session 10, identity 9 (3 son el cliente Prisma generado), admin-dashboard 9, catalog 4, shared-types 4, gateway 3, y raíz/brain/.team 8.
- **Hay 9 roturas que git fusiona sin avisar** (S1-S10 en `inv-backend.md`). Por ejemplo: `hashRefreshToken` declarado dos veces en identity, la clave `password` duplicada, dos `getSession` en ordering, una ruta duplicada en el gateway, `destination` perdido en el adaptador de catálogo (el monitor de bar dejaría de recibir pedidos) y `tables.flow.test.tsx` sin import. Todo eso se arregla técnicamente, sin decisión tuya.
- **Migraciones Prisma: sin drama.** main solo añade `DISABLED` a `UserStatus` (identity). La línea reconciliada (las de wip más la de main por timestamp) migra limpia sobre una BD vacía. Sobre una BD de wip, `migrate deploy` solo agrega DISABLED. Sobre la de main, aplica las 3 de identity y las de catalog y ordering, aunque sean "anteriores", sin `resolve`; el riesgo es mínimo (los CHECK validan filas existentes). No hace falta `migrate reset` ni `down -v`.
- **Choques grandes de producto**:
  1. main sigue en la línea **Lima & Tinta** (unos 180 usos de tokens que wip eliminó), así que lo de main se vería sin estilo dentro de Suite.
  2. Los **modelos de mesa son incompatibles**: main tiene `active|inactive|deleted` con lotes, borrado lógico y QR atómico; wip tiene `AVAILABLE|OCCUPIED|RESERVED|DISABLED` con zonas, reservas y borrado físico. Tal cual, toda mesa de wip daría `TABLE_INACTIVE`.
  3. Las **matrices de STAFF son opuestas** y los tests de cada rama lo fijan.
  4. Hay **dos UIs de equipo**.
  5. Hay **dos checkouts**: main tiene lock, reservas y outbox contra doble cobro; wip tiene el 409 D2, el override, billRequested y DIAN.

## Decisiones (responde con el número; "recomendada" acepta mi propuesta)

**Q1. Estrategia.** (A, recomendada) Merge de `origin/main` en una rama `integracion/main-wip` creada desde `wip` (7334372), con commits solo en esa rama. agy trabaja en un worktree **fuera de OneDrive**: `C:\Users\jcgm1\Projects\resto-integracion`. (B) Rebase de wip sobre main, unos 14 commits con conflictos uno a uno. (C) Cherry-pick parcial.

**Q2. Línea gráfica.** (A, recomendada) **Suite es definitiva**. Se descartan el dashboard rediseñado de main (`dashboardStyles.ts` y los mocks `.impeccable/mocks`) y se reestiliza en Suite todo lo de main que sobreviva (mesas por lotes, equipo, checkout). Los ingresos en COP ya existen en wip con `formatCOP`. (B) Conservar el dashboard de main y portarlo a Suite, lo que cuesta más.

**Q3. Mesas: dónde viven en el panel.** (A, recomendada) Se quedan en "Resumen y Mesas" de `/dashboard` (wip) con un **modo gestión** que añade las acciones de main (crear en lote, editar en lote, borrar en lote y rotar QR), adaptadas a zonas y estados de wip. El alta en lote pide una zona común. (B) Restaurar `/mesas` de main como página de configuración aparte, dejando `/dashboard` para la operación.

**Q4. Mesas: borrado y estados.** (A, recomendada) **Borrado lógico (main)**, que conserva el histórico de pedidos y pagos ligados a `tableId`. Antes de borrar se aplica la regla 409 de wip: no se borra con sesión activa o `billRequested` ni con reserva vigente, lo que además cierra un bug de main. Por dentro se guarda el ciclo de vida de main (`active/inactive/deleted`) y la ocupación de wip (`AVAILABLE/OCCUPIED/RESERVED`) se calcula; `DISABLED` de wip equivale a `inactive`. Los datos Redis existentes se migran con un script idempotente. (B) Borrado físico de wip.

**Q5. STAFF.** (A, recomendada) STAFF sigue existiendo en el enum y la API por compatibilidad, pero **ya no se crea desde la UI**: lo sustituyen WAITER, CASHIER y MONITOR. Si existe, ve Resumen y Mesas, Monitor de Cocina, Terminal de Meseros, Checkout y Ajustes > "Mi contraseña"; no ve Menú, Pagos ni la gestión de equipo. (B) Matriz de main: KDS, Mesas, Checkout y su contraseña. (C) Matriz de wip: todo salvo Menú y Ajustes. (D) Eliminar STAFF y migrar los usuarios STAFF existentes a WAITER.

**Q6. Gestión de equipo.** (A, recomendada) Una sola sección **Equipo** en `/ajustes` con la UX de main (tabla y modales para cambiar rol, desactivar y resetear contraseña, más "Mi contraseña"), ampliada a los roles de wip (WAITER, CASHIER y MONITOR con tipo cocina/bar). La facturación DIAN de wip va en su propia pestaña "Facturación". Además se quita el flag `multi-language` que hoy oculta `/ajustes` en demo y producción, un bug latente de wip. Reglas propuestas:
  - solo ADMIN crea y edita; MANAGER **solo lee** el listado (wip lo usa para asignar meseros; main lo prohibía);
  - contraseña obligatoria de 8 o más caracteres al crear (main), porque wip dejaba usuarios INVITED que nunca podían entrar;
  - email único global (main), coherente con el login solo por email;
  - **no** se crean otros ADMIN desde la UI (main); un ADMIN no puede cambiarse su propio rol ni desactivarse.
  - (B) Igual, pero permitiendo crear ADMIN (como wip). (C) Otra regla: dímela.

**Q7. ¿Quién cancela órdenes?** (A, recomendada) Solo ADMIN y MANAGER, tanto en `PATCH /orders/:id/status → CANCELLED` como en `/cancel`, coherente con el ADR D2. Al cancelar también se cancelan `kitchenStatus` y `barStatus`, para que la orden no se quede en el KDS. **Cambio para wip:** STAFF, WAITER y MONITOR ya no podrán cancelar desde sus pantallas. (B) Mantener lo de wip, donde STAFF, WAITER y MONITOR también cancelan.

**Q8. Pagos en el menú lateral.** (A, recomendada) Sigue fuera (wip): hoy es "Próximamente" y el cobro vive en Checkout y en la Terminal de Caja. (B) Vuelve al menú (main).

**Q9. Huecos de seguridad que aparecen al cruzar la matriz.** Algunos vienen de antes y otros los abre el merge:
  - H1 (main): un guest puede leer órdenes de otra mesa del mismo tenant, porque compara `'guest'` frente a `GUEST`.
  - H2 (wip): CASHIER, MONITOR y CUSTOMER operan el carrito de cualquier sesión mandando `body.sessionId`.
  - H4 (lo abre el merge): `lib/auth.ts` de main deja pasar al panel completo a los roles que no conoce (WAITER, CASHIER y MONITOR).
  - H5 (wip): cualquier usuario autenticado abre cualquier terminal.
  - Opciones: (A, recomendada) se corrigen en este hilo con tests, porque la matriz reconciliada que pide el objetivo los toca igualmente y H4 lo crea el propio merge. (B) Solo H4 aquí y el resto en un hilo aparte.

**Q10. Hooks y CI de main.**
  - El guard de comandos destructivos usa `python3`, que en este PC es el alias de la Microsoft Store y no protege nada, y `notify.sh` usa `osascript` (solo macOS).
  - La CI de main no pasaría: el harness espera `/health` con `status:'ok'` y la suite de wip trae tests de contrato que necesitan Postgres y Redis.
  - Opciones: (A, recomendada) `.claude/settings.json` **no** se versiona (regla de wip); los archivos `.team/guard` se conservan sin activar (adaptarlos a Windows queda para otro hilo); la CI se ajusta al health `live`/`ready` y los tests de contrato de wip se corren dentro del harness `test-real` de main, que levanta su propio compose. (B) Versionar los hooks adaptados a Windows (`py`) dentro de este hilo. (C) Que la CI levante Postgres y Redis como *services* de GitHub Actions y corra la suite completa.

**Q11. Equipo de agentes y bóveda.** main cambió el planificador a codex en `.team/team.toml` y `Protocolo.md`, y añadió `second-brain/`, una segunda bóveda Obsidian que duplica `brain/`. (A, recomendada) `brain/` y `.team/` se quedan con la versión de wip (la vigente), y se anexan los handoffs y verificaciones de main que no chocan; `second-brain/` se descarta. (B) Conservar `second-brain/`.

**Q12. Stack Docker durante la integración.** Los `container_name` son iguales en las dos ramas, así que no pueden convivir dos stacks. (A, recomendada) agy para el stack de wip **sin `-v`** y levanta el de la integración desde el worktree con **volúmenes nuevos** (proyecto compose `resto-integracion`), lo que prueba la migración sobre una BD vacía. El camino de las BDs existentes se prueba sobre una **copia** (`pg_dump`/restore a una BD temporal) de la BD de wip y de la de `resto-main-test`, sin tocar los volúmenes originales. Al terminar, el stack de wip se puede volver a levantar tal cual. (B) Probar directamente sobre el volumen de wip; no lo recomiendo.

## Decisiones técnicas que tomo yo (salvo objeción)

- **Códigos de error de ordering:** los de wip, porque el frontend ya los maneja: `TABLE_MISMATCH` 409 y `SESSION_NOT_ORDERABLE`. `SESSION_NOT_ACTIVE` queda para "sesión ya pagada", y el checkout acepta también sesiones en `billRequested`. Main lo bloqueaba, y eso rompería el flujo de pedir la cuenta.
- **Checkout:** parte de la base de main (lock, reservas y outbox). El chequeo de órdenes pendientes (409 D2) y `cancelForCheckout` van dentro del lock y en la misma transacción que el pago. La factura DIAN va fuera del lock. En el frontend se porta la protección contra doble cobro de main al checkout de wip.
- **Refresh de identity:** `rotate()` atómico de wip más el chequeo de main de que el usuario está ACTIVE (si no lo está, se revocan todos sus tokens).
- **Gateway:** se limpian las cabeceras de identidad que envía el cliente (main), se añade `x-internal-token` (wip) y se deja un solo arreglo del body `{}` (el de main, con tests contra un servidor real).
- **Catalog:** obtiene el rol del JWT verificado (main) o de `x-user-role` solo si viene con un `x-internal-token` válido (wip). Las queries de detalle bloqueadas para guest se quedan como en main.
- **Session:** un único script Lua (el de main, ampliado a `billRequested`), con el cierre seguro de main y el touch de TTL de wip.
- **Infra:**
  - catalog publicado en `127.0.0.1:4002`, como en wip (A13 lo usa);
  - el `package.json` reúne los scripts de las dos ramas;
  - el cliente Prisma se regenera y sigue versionado en este merge (dejar de versionarlo va en otro hilo);
  - los `tsbuildinfo` salen del índice;
  - `PRODUCT.md` parte de wip y se le añaden las capacidades de main que sobrevivan.

## Lo que viene después de tus respuestas

1. Escribo el ADR `brain/Decisiones/2026-11-30-integracion-main-wip.md` y la **matriz de roles por ruta reconciliada**.
2. Envío el plan a agy en oleadas:
   - W0: rama, worktree, merge y stack;
   - W1: shared-types;
   - W2: identity y Prisma;
   - W3: session, catalog y gateway en paralelo;
   - W4: ordering;
   - W5: admin-dashboard y PWA;
   - W6: matriz de autorización como test real (sin nock), batería completa y e2e-checkout-pending.
3. Reviso de verdad y paso `listo-para-verificar` a claude.

Nada de esto toca `main` ni `wip/correcciones-qa-y-notas`, y no hay push.
