# Contraste de los informes de los PR 1 y 2 con `main`

Base: `origin/main` `1f28866` (PR 4 fusionado), en un clon limpio. Informes: `pr1-informe.md`, `pr2-review.md` y los tres anexos del PR 2 (`backend.md`, `ordering.md`, `frontend.md`).

**Resultado: 71 hallazgos únicos. 30 resueltos, 18 parciales, 21 abiertos y 2 no verificables desde el código.** Además aparecieron 3 defectos nuevos. Lo que los informes marcaban como crítico o alto en permisos, cobros negativos, pedidos tras el cobro y sesiones duplicadas está resuelto.

Los tres más urgentes de lo que queda:

1. **Notas del carrito (O9):** al repetir un plato con otra nota, la última reemplaza a la anterior. Puede perderse un aviso de alergia.
2. **Panel sin pedidos nuevos (N2):** si se corta la conexión entre el gateway y ordering, cocina sigue "en vivo" pero no recibe nada.
3. **Cambios de estado simultáneos (O6):** un cambio tardío puede reactivar un pedido cancelado.

## Cómo leer las tablas

- **Comprobó:** quién confirmó el estado leyendo el código. `claude` y `planner` lo leyeron directamente; `subagente` es una sola lectura, sin segunda comprobación. Nada se reprodujo en vivo para este contraste.
- **Tests citados:** existen en `1f28866`. No se volvieron a ejecutar aquí; la última batería completa verde es la de `0310b4f`, el mismo código.
- **Esfuerzo:** S = un cambio acotado en un servicio o pantalla; M = varios archivos o concurrencia, con tests reales; L = varios servicios o una decisión de producto previa.
- **IDs:** `R`, `U` = PR 1. `OF1-OF9` = "Otros puntos de frontend" del PR 1, en orden. `REQ` = "Requisitos pendientes" del PR 1. `B`, `O`, `F` = anexos del PR 2; `OM` y `FM` = sus hallazgos menores, en orden. `T1-T14` = filas de la tabla principal del PR 2. `CFG` = su apartado de configuración. `V1-V7` = su revisión visual. `N` = defecto nuevo.
- **Rutas:** `ord/` = `services/ordering/src/`, `ord-real/` = `services/ordering/test-real/`, `ses/` = `services/session/src/`, `idn/` = `services/identity/src/`, `cat/` = `services/catalog/src/`, `gw/` = `services/gateway/src/`, `admin/` = `apps/admin-dashboard/src/`, `admin-test/` = `apps/admin-dashboard/test/`, `pwa/` = `apps/client-pwa/src/`, `pwa-test/` = `apps/client-pwa/test/`, `ui/` = `packages/ui-components/src/`, `menu PWA` = `pwa/app/t/[tenantId]/[tableId]/menu/page.tsx`.

## Lo abierto, por hilos y en orden de prioridad

| Orden | Hilo propuesto | Incluye | Gravedad | Esfuerzo |
|---|---|---|---|---|
| 1 | `notas-carrito` | O9 | alta | M |
| 2 | `panel-tiempo-real` | N2 (S), O13 (S), FM2 (S), N3 (S), O11 (M) | alta por N2 | M |
| 3 | `confirmacion-y-estados` | O6 (M), N1 (S) | media | M |
| 4 | `extras-en-caja` | PR2-MOD (S) | media | S |
| 5 | `errores-comensal` | F6 (S), F7 (S), F8 (S), PR2-isMounted (S), FM3 (M) | media | M |
| 6 | `sesion-panel` | F2 (M), B11 (S), U01 (S), B10 (S), B03 (S) | media | M |
| 7 | `teclado-y-lectores` | F5 (M), FM4 (S), V4 (S) | media | M |
| 8 | `carta-movil` | V1 (M), V2 (S), V3 (M), V5 (S), FM5 (S, medir primero) | media por V1 | M |
| 9 | `validaciones-backend` | B08 (S), OM1 (S), OM2 (S), O10 (S), OM10 (S), OM4 (S) | baja | M |
| 10 | `avisos-durables-y-volumen` | O12 (L), OM9 (M), OM6 (M) | media | L |
| 11 | `ci-y-dependencias` | OF7 (M), versión de Next (S, sin revisar compatibilidad) | media | M |
| 12 | `operacion-produccion` | REQ-operación (L), clave de Redis (S), red del despliegue (no verificable) | alta antes de abrir al público | L |

N1 no traía estimación de los informes. La S es mía: basta con que el fallo de catálogo o de precio pase por el mismo bloque que ya restaura la reserva, más su test.

El hilo 12 va al final porque depende de dónde se despliegue. Si hay fecha de apertura, pasa al primer lugar.

**Decisiones de producto, no defectos:** pasarela de pago, historial de cobros y analíticas, uso sin conexión, y las tres direcciones de diseño del PR 2 (`Operación`, `Bistró`, `Lima esencial`). Estas últimas se escribieron contra "Lima & Tinta", que ya fue sustituida por "Suite" (`DESIGN.md:1-12`).

## Defectos nuevos

No están en los informes ni en el recuento.

| ID | Defecto | Evidencia | Comprobó | Gravedad | Esfuerzo |
|---|---|---|---|---|---|
| N1 | Si el catálogo falla o un producto no está disponible al confirmar, el carrito aparece vacío. Los productos quedan en la reserva y reaparecen al añadir otra cosa, lo que puede duplicar cantidades | `ord/application/OrderUseCases.ts:354-359` falla fuera del bloque que restaura (`:452-471`); el `finally` solo libera el bloqueo | claude y planner | media | S |
| N2 | Si se corta la conexión entre gateway y ordering, el panel sigue conectado al gateway pero no recibe pedidos ni recarga | `gw/proxy/socketProxy.ts:45-67`: conexión interna sin reconexión ni aviso al cliente | claude y planner | alta | S |
| N3 | Un pedido que llega a cocina mientras se recarga la lista puede desaparecer hasta la siguiente carga | `admin/app/(panel)/kds/page.tsx:88` reemplaza la lista entera | subagente | baja | S |

## Abiertos (21)

| ID(s) | Hallazgo | Evidencia | Lo que queda | Comprobó | Gravedad | Esfuerzo |
|---|---|---|---|---|---|---|
| O9 | Unir líneas iguales mezcla las notas de unidades distintas | `ord/domain/merge.ts:18-25` ignora notas; `ord/infrastructure/persistence/RedisCartRepository.ts:145-146` reemplaza la nota | Que la nota forme parte de la identidad de la línea, al añadir y al restaurar la reserva | claude y planner | alta | M |
| O6 | Un cambio de estado tardío reactiva un pedido cancelado | `ord/infrastructure/persistence/PrismaOrderRepository.ts:318-319` actualiza solo por `id` | Actualizar solo si el estado sigue siendo el esperado y responder 409 si no. También afecta a cocina y barra, que se pisan entre sí | claude y planner | media | M |
| PR2-MOD (desglose), V6 (extras) | Caja no detalla los extras y las líneas no suman el total | `admin/components/checkout/index.tsx:399-413`; mismo error en los ítems de facturación, `ord/application/ConfirmCheckout.ts:321-328`. El carrito sí los muestra | Mostrar los extras y sumarlos a la línea, también en facturación | claude | media | S |
| F6, OF1 | Una avería del catálogo se ve como "No hay platos disponibles" | `pwa/lib/api.ts:238-243` no mira `res.ok` ni `data.errors` | Lanzar el error para que salga el aviso con reintento que ya existe | claude | media | S |
| F5, OF6 (teclado), V7 (teclado) | Platos de la carta y mesas de caja no se abren con teclado | `ui/bento/BentoCard.tsx:38-46` es un `article` con `onClick` | Usar botón o enlace nativo y probar Tab, Enter y Espacio | claude | media | M |
| O13, OM3, FM7 | Tras cobrar, cocina sigue viendo la petición de cuenta (el terminal de mesero sí se actualiza: escucha el cobro, `terminal-mesero/page.tsx:136`) | `ord/application/ConfirmCheckout.ts:416-425` resuelve sin publicar `service-call.resolved` | Publicar el evento por cada llamada resuelta. Hoy se corrige al recargar | subagente | media | S |
| O11 | El socket sigue recibiendo datos tras caducar el token | `ord/infrastructure/realtime/SocketIoRealtimeEmitter.ts:36` y `gw/proxy/socketProxy.ts:26-37` verifican solo al conectar | Desconectar al caducar y al revocar permisos | subagente | media | M |
| OM9 | La lista de pedidos carga todo el historial | `ord/infrastructure/persistence/PrismaOrderRepository.ts:150-171` sin límite; cocina la pide sin filtro (`admin/lib/api/kds.ts:10`) | Paginar o limitar por fecha, y pedir solo estados activos en cocina | subagente | media | M |
| B11, REQ (logout) | El gateway publica `/v1/auth/logout` pero identity no la tiene | `gw/routes/routeTable.ts:16`; ninguna ruta `logout` en `idn/`. El panel solo borra sus datos locales (`admin/lib/auth/logout.ts:3-10`) | Crear la ruta, que revoque el token de renovación, y llamarla desde el panel | planner | media | S |
| FM3 | Cambios rápidos de cantidad en el carrito se pisan | menu PWA:176-188; `pwa/components/cart/CartLineItem.tsx:83-84` envía cantidad absoluta | Bloquear la línea mientras guarda y descartar respuestas viejas | subagente | baja | M |
| FM4, V7 (nombre de diálogos) | Los diálogos de plato y carrito no tienen nombre para lectores de pantalla | `pwa/components/ProductDetailSheet.tsx:136-140`, `pwa/components/cart/CartSheet.tsx:93-97` | Enlazar cada diálogo con su título | subagente | baja | S |
| V2 | La carta no muestra restaurante ni mesa | menu PWA:361-380 | Añadir ambos al encabezado | subagente | baja | S |
| O10 | Las salas de invitados del socket no separan restaurantes | `ord/infrastructure/realtime/SocketIoRealtimeEmitter.ts:51`, `:66` | Añadir el restaurante a la sala. Riesgo bajo: los identificadores son aleatorios | subagente | baja | S |
| OM1 | Filtrar llamadas por `resolved` devuelve siempre vacío | `ord/infrastructure/persistence/RedisServiceCallRepository.ts:104` | Implementar el filtro o quitarlo | subagente | baja | S |
| OM2 | Repetir la misma opción cuenta como selecciones distintas | `ord/domain/pricing.ts` (`selectionsByGroup`), `ord/application/CartUseCases.ts:184` | Rechazar opciones repetidas | subagente | baja | S |
| OM4 | El fin de sesión no se emite al invitado | `ord/infrastructure/realtime/realtimeWiring.ts:32-40` | Emitirlo si la PWA llega a usar socket. Hoy no tiene efecto visible | subagente | baja | S |
| OM10 | Los tipos de eventos no incluyen el cobro | `packages/shared-types/src/ordering/ports.ts:63`; `as any` en `realtimeWiring.ts:22`, `:32` | Tipar todos los eventos | subagente | baja | S |
| Límites PR 1 y 2 (Next) | Las dos apps declaran Next 14.2.15, anterior a la 14.2.35 con la que se hicieron los informes | `apps/*/package.json:15` | Actualizar. No revisé los avisos de seguridad de esa versión | planner | sin evaluar | S |
| REQ (pasarela) | No hay pago real con proveedor | Sin integración de proveedor en `apps/*/src` ni `services/*/src` | Decisión de producto | subagente | decisión | L |
| REQ (historial y analíticas) | No hay historial de cobros ni analíticas | `admin/app/(panel)/pagos/page.tsx:8-69` sin datos; `admin/app/(panel)/dashboard/page.tsx:1354-1360` | Decisión de producto | subagente | decisión | L |
| REQ (offline) | La PWA no funciona sin conexión | Solo `apps/client-pwa/public/manifest.json`, sin service worker | Decisión de producto | subagente | decisión | L |

## Parciales (18)

| ID(s) | Hallazgo | Ya resuelto | Lo que queda | Comprobó | Gravedad | Esfuerzo |
|---|---|---|---|---|---|---|
| F2, R07 (renovación simultánea), T8 | Varias renovaciones de sesión a la vez borran la sesión nueva | Dentro de una pestaña: `admin/lib/api.ts:171-192`; `admin-test/auth.refresh.concurrency.test.ts:37` | Entre dos pestañas sigue pasando, y un fallo de red al renovar cierra la sesión (`admin/lib/api.ts:137-157`) | subagente | media | M |
| F7, OF2, V6 (avisos) | Añadir un plato cierra el detalle aunque falle | El error ya se ve en la página: menu PWA:569-588 | `pwa/components/ProductDetailSheet.tsx:126-132` cierra sin esperar: se pierden extras, cantidad y nota | subagente | media | S |
| OF5, V1 | El botón del carrito tapa "Pedir la cuenta" | Ya no tapa ese botón: `pwa/components/cart/CartFab.tsx:10-12` | Por las medidas del código, tapa el campo de mensaje al mesero y el pie tapa el final de la carta. "Pedir la cuenta" sigue dominando. Falta medir a 375px | subagente | media | M |
| U01 | Registro y acceso muestran "Failed to fetch" | Registro: `admin/app/(auth)/register/page.tsx:43-49` | El acceso aún muestra el texto crudo: `admin/app/(auth)/login/page.tsx:49-53` | subagente | media | S |
| FM2 | El tiempo de cada pedido en cocina se congela sin eventos | El punto de color avanza solo: `ui/kit/SlaDot.tsx:54-61` | El número de minutos no: `admin/components/kds/KdsOrderCard.tsx:59-66` | subagente | media | S |
| O12, REQ (outbox) | Si falla el aviso tras guardar, el pedido queda sin notificar y el cliente ve un error | Cobro: `ord/application/ConfirmCheckout.ts:443-473`; `ord-real/paid_session_concurrency.test.ts:490` | Pedidos, cambios de estado y llamadas siguen igual (`ord/application/OrderUseCases.ts:477-488`). El aviso pendiente del cobro solo sale si alguien reintenta | subagente | media | L |
| OF7, OF8, OM11, límites (CI) | Sin análisis de código, sin CI y sin pruebas con servicios reales | `eslint` real, `.github/workflows/ci.yml` con instalación limpia, build, tests y `test:hardening` con Postgres y Redis | El CI no ejecuta `lint`. Faltan pruebas de navegador y de eventos de Redis hasta el socket | planner (CI), subagente (resto) | media | M |
| B10 | Usuarios y restaurantes suspendidos siguen entrando | Usuarios: `idn/application/Login.ts:57-59` y `RefreshSession` exigen `ACTIVE` | El estado del restaurante no se mira. Hoy no encontré ninguna ruta que suspenda un restaurante | planner | baja | S |
| B03, T3 | Un invitado puede leer el perfil de otro restaurante | `gw/proxy/httpProxy.ts:14-31` borra las cabeceras de identidad del cliente | `/identity/me` busca por `id` sin comprobar el restaurante (`idn/app.ts:179-195`). Ya no se llega por el gateway | planner | baja | S |
| B08 | Renombrar una categoría falla o cambia otra | Renombrar usa el `id`: `cat/infrastructure/persistence/PrismaCategoryRepository.ts:41-54` | Crear con un nombre que ya existe cambia la categoría existente (orden, estado y destino cocina o barra). Renombrar a un nombre ocupado no tiene error propio | planner | baja | S |
| F8, OF3 | Al caducar la sesión del comensal la pantalla no reacciona | La pantalla de QR aparece sola: `pwa/components/GuestSessionGuard.tsx:18` | La consulta del carrito cada 5 s sigue corriendo: menu PWA:155-167 | subagente | baja | S |
| PR2-isMounted | La carga del menú perdió la protección al desmontar | La carga inicial la recuperó: menu PWA:107-152 | "Reintentar" no descarta respuestas tardías: menu PWA:85-105 | subagente | baja | S |
| OM6 | Consultas de catálogo una por producto y sin límite de espera | Límite de espera: `ord/infrastructure/catalog/GraphqlCatalogValidationAdapter.ts:49-52` | Sigue haciendo una consulta por producto | subagente | baja | M |
| V3 | Tarjetas muy altas y huecos de funciones no disponibles | Los huecos se ocultan: `admin/app/(panel)/dashboard/page.tsx:1349-1352` | La carta y la gestión del menú siguen con tarjetas altas: `pwa/components/ProductListCard.tsx:38-43` | subagente | baja | M |
| V4, OF6 (títulos) | Menú solo con iconos y títulos duplicados | Nombres visibles en escritorio: `admin/app/(panel)/PanelShell.tsx:390-427` | A 1024px o menos quedan solo iconos. `/menu` tiene dos `h1`, cocina repite título y la carta salta de `h1` a `h3` | subagente | baja | S |
| V5 | El precio se presenta como indicador y sin formato | Formato: `packages/shared-types/src/common/format.ts:1-9` | Sigue la etiqueta "Precio" en cada plato y la moneda siempre es COP | subagente | baja | S |
| CFG (Redis) | Redis publicado sin clave | Solo escucha en el propio equipo: `docker-compose.yml:29` | Sigue sin clave y con `protected-mode no` (`infra/redis/redis.conf:2-3`) | planner | baja | S |
| REQ (operación) | Faltan HTTPS, copias, logs y alertas | Comprobación de disponibilidad: `gw/app.ts:81` | En el repo no hay HTTPS, copias con restauración ni alertas. El despliegue podría aportarlos | subagente | alta antes de abrir al público | L |

## No verificables desde el código (2)

| ID(s) | Hallazgo | Por qué | Cómo comprobarlo |
|---|---|---|---|
| FM5 | El panel podría desbordarse en móvil | Hay anchos fijos de 300px (`admin/app/(panel)/kds/page.tsx:330`, `:461`), pero hace falta un navegador | Abrir `/kds` y `/checkout` a 375px y comparar `scrollWidth` con `innerWidth` |
| R08 (casilla 4) | Confirmar la red del despliegue | No hay un despliegue descrito en el repo | Revisar qué puertos quedan expuestos en el servidor real |

## Resueltos (30)

| ID(s) | Hallazgo | Evidencia | Comprobó |
|---|---|---|---|
| R01, B01, T1 | Un invitado podía modificar el catálogo | `cat/interfaces/graphql/resolvers.ts` (`assertAdminOrManager` en todas las mutaciones); `services/catalog/test-real/authorization.test.ts` | planner |
| B02, T2 (disponibilidad) | Cambiar la disponibilidad afectaba a otro restaurante | `cat/infrastructure/persistence/PrismaProductRepository.ts` (`setAvailability`); `services/catalog/test-real/tenant_isolation.test.ts` | planner |
| B09, T2 (relaciones) | Se podían asociar modificadores o categorías ajenos | Mismo archivo (`attachModifierGroup`, `:113`) y `cat/application/ProductUseCases.ts:84-87`; mismo test | planner |
| R02, O1, T4 | Cantidades y cobros negativos | `ord/interfaces/http/cart.routes.ts:28`, `ord/domain/validation.ts`; `ord-real/quantity.test.ts:120` | subagente |
| R03, O2, T6 | Pedidos aceptados después del cobro | `ord/application/OrderUseCases.ts:165`, `:410-420`; `ord-real/paid_session_concurrency.test.ts:136` | subagente |
| R04, B07, T9 | Abrir el mismo QR a la vez creaba varias sesiones | `ses/infrastructure/redis/RedisTableSessionRepository.ts:187`; `services/session/test-real/session_atomic.contract.test.ts:106` | subagente |
| R05 (confirmar), O3, T10 | Confirmar borraba lo que otro comensal añadía | `ord/infrastructure/persistence/RedisCartRepository.ts:198-258`; `ord-real/cart_reservation_concurrency.test.ts:128`. La reserva introdujo N1 | subagente |
| R05 (añadir), O5 | Añadidos simultáneos perdían cantidades | `ord/infrastructure/persistence/RedisCartRepository.ts:89-174`; `ord-real/cart_concurrency.contract.test.ts:92` | subagente |
| R06, O7 | El cliente elegía la mesa del pedido | `ord/application/sessionGuard.ts:11-25`; `ord-real/session_guards.contract.test.ts:390` | planner |
| R07 (hash), B06, T7 | La renovación de sesión nunca funcionaba | `idn/infrastructure/prisma/PrismaRefreshTokenRepository.ts:39`; `services/identity/test-real/refresh.test.ts` | planner |
| R08 (casillas 1 a 3), B04, CFG (puertos) | Se podía evitar el gateway | Solo se publica el 4000; el resto escucha en `127.0.0.1` (`docker-compose.yml`). Los cuatro servicios exigen el secreto interno | planner |
| B05, CFG (JWT) | Secreto JWT público por defecto | `JWT_SECRET` obligatorio para arrancar | planner |
| R12, B12 | El estado de salud no comprobaba nada | `gw/app.ts:81` (`/health/ready` responde 503) | planner |
| O4, T11 | El personal cancelaba pedidos por otra vía | `ord/interfaces/http/orders.routes.ts:201`; `services/ordering/test/integration/paid_session_and_cancellation.test.ts:297` | planner |
| O8, PR2-MOD (carrito), T14 | El carrito mostraba mal el precio de los extras | `ord/application/CartUseCases.ts:157-201`; `services/ordering/test/unit/cart_modifiers.test.ts:25` | subagente |
| OM5 | Un cobro simultáneo respondía 201 en vez de 200 | `ord/application/ConfirmCheckout.ts:215-229` | subagente |
| OM7 | Comportamiento de pruebas en código productivo | Sin rastro de `smoke` ni `session-catalog-down` en `ord/` | subagente |
| OM8 | El cierre de sesión no tenía límite de espera | `ord/infrastructure/session/HttpSessionServiceAdapter.ts:208-222`; `services/ordering/test/integration/session_timeout.test.ts:47` | subagente |
| F1, T5 | Caja podía mostrar una cuenta y cobrar otra | `admin/app/(panel)/checkout/page.tsx:193-301`; `admin-test/checkout.concurrency.test.tsx:85` | subagente |
| F3, R09 (casillas 1 y 2), T12 | Cocina mostraba un tablero vacío si fallaba la carga | `admin/app/(panel)/kds/page.tsx:85-109`, `:390-510`; `admin-test/kds.test.tsx:285` | subagente |
| F4, R09 (casillas 3 y 4), T13 | Cocina no recuperaba pedidos tras desconectarse | `admin/app/(panel)/kds/page.tsx:161-172`; `admin-test/kds.socket.test.tsx:42`. Ver N2 y N3 | subagente |
| R10, FM6 | El botón "Pagar" del comensal no hacía nada | Ya no existe; queda "Pedir la cuenta": menu PWA:281-296; `pwa-test/r10.bill-request.test.tsx:29` | subagente |
| R11, FM1 | Errores de caja invisibles sin cuenta cargada | `admin/app/(panel)/checkout/page.tsx:547-783`; `admin-test/checkout.flow.test.tsx:930` | subagente |
| U02 | "Lista" y "Mapa" no explicaban su diferencia | Un único "Plano de Mesas": `admin/app/(panel)/dashboard/page.tsx:1365-1388` | subagente |
| U03 | Filtro redundante y estados confusos | menu PWA:306-343, `:469-567`; `pwa-test/u18.pwa-clarity.test.tsx:27` | subagente |
| U04 | El cliente creía poder editar un pedido enviado | `pwa/components/cart/OrderConfirmationCard.tsx:213-247`; `pwa-test/u18.pwa-clarity.test.tsx:138` | subagente |
| OF4 | Las pestañas apuntaban a un panel inexistente | `ui/kit/TabsPill.tsx:62`; `packages/ui-components/test/kit-structure.test.tsx:125` | subagente |
| OF9 | El README anunciaba un `e2e.mjs` inexistente | `README.md:384` indica `pnpm test:e2e`, que existe | subagente |
| REQ (ajustes) | No había pantalla de ajustes | `admin/app/(panel)/ajustes/page.tsx`; `admin-test/ajustes.team.test.tsx:93` | subagente |
| REQ (empleados e invitaciones) | No había gestión de empleados | Equipo dentro de Ajustes. El admin crea la cuenta con contraseña (`idn/application/InviteUser.ts:27-89`); no hay invitación que aceptar | planner |
