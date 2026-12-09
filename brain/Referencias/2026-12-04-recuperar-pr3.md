# Qué recuperar del PR 3

- **Fecha:** 2026-12-04
- **Hilo:** `recuperar-pr3`, ronda 1 (solo análisis)
- **Comparado:** `origin/feat/roles-y-monitor` (`a18aa29`) con `origin/main` (`e123f2d`), después de `git fetch`.
- **Método:** lectura del código de las dos ramas y simulación de cada commit sobre `main` con `git merge-tree`, que no toca ninguna rama. No ejecuté tests ni abrí el navegador.

## Conclusión

- **No conviene fusionar la rama.** El PR 4 ya integró la misma base con otras decisiones, y la fusión completa da más de 160 archivos en conflicto.
- **Sí conviene rescatar 12 funciones o arreglos**, rehechos sobre `main` en 13 PR pequeños.
- **Tres son fallos que `main` tiene hoy:** el monitor no muestra el nombre de la mesa, el personal de terminal no puede cambiar su contraseña y una reserva vieja impide borrar su mesa.
- **Los 2 avisos de GitGuardian son una clave de prueba.** No hay nada que rotar.

Abreviaturas de rutas: `admin` = `apps/admin-dashboard/src`, `pwa` = `apps/client-pwa/src`, `ui` = `packages/ui-components/src`, `tipos` = `packages/shared-types/src`, `gw`, `idn`, `ses`, `ord` = `services/{gateway,identity,session,ordering}/src`.

## Inventario

### Falta o está a medias

| # | Función | Estado | Cómo está `main` | Commit del PR 3 |
|---|---|---|---|---|
| 1 | Nombre de la mesa en los monitores de cocina y bar | falta | MONITOR no puede pedir `GET /v1/tables` (`gw/routes/routeTable.ts:67`, `ses/interfaces/http/tables.routes.ts:217`), así que la tarjeta (`admin/components/kds/KdsOrderCard.tsx:175`) muestra "Mesa · " y un código corto | `d7c6547` |
| 2 | Cambiar la contraseña desde las terminales | falta | Solo se puede en `/ajustes` (`admin/app/(panel)/ajustes/page.tsx:532`), y mesero, caja y monitor no entran ahí (`admin/lib/auth/roles.ts:74`) | `d7c6547` |
| 3 | Baja de mesas con reservas | parcial | El borrado ya comprueba las reservas en una sola operación. Falta: una reserva pasada que nadie cerró bloquea la mesa para siempre (`ses/infrastructure/redis/RedisTableRepository.ts:254`), y se puede crear una reserva mientras se borra la mesa (`ses/infrastructure/redis/RedisReservationRepository.ts:33`) | `7313f70` |
| 4 | Lista de mesas en caja | falta | Una respuesta vieja puede pisar a una nueva (`admin/app/(panel)/checkout/page.tsx:92-94`). Tampoco se agrupan las sesiones repetidas de una mesa | `d7cf54d` |
| 5 | Ventas del día y ticket promedio | falta | Hay tarjetas "Próximamente" ocultas (`admin/app/(panel)/dashboard/page.tsx:1360`; `ui/feature-guard/featureFlags.ts:19`). No existe la API | `8f3c5f5` |
| 6 | Ruta del plato (Recibido, En cocina, Listo, Entregado) | parcial | Solo hay un historial en texto (`admin/components/kds/KdsOrderCard.tsx:360`) | `f9b0d60`, `bf43f75` |
| 7 | Historial de una orden para caja | falta | El servicio no admite a CASHIER (`ord/application/OrderUseCases.ts:583`) | `bf43f75` |
| 8 | Modales compartidos: foco atrapado, fondo bloqueado y hoja en tablet | parcial | `ModalConfirm` ya maneja Escape y foco. Otros 13 archivos montan sus modales a mano; los de `/ajustes` (3) y terminal de mesero (2) no tienen código para cerrar con Escape | `46a1dad`, `f311ba1` |
| 9 | Moneda y formato por restaurante | parcial | Existe `formatCOP`, fijo en COP y es-CO (`tipos/common/format.ts:1-9`). La factura también fija COP (`ord/infrastructure/invoice/MocaInvoiceProvider.ts:37`) | `02c2745` |
| 10 | Foto de perfil del personal | falta | Sin columna, API ni pantalla | `46a1dad` |
| 11 | Editor de espacios (zonas dibujadas en metros) | falta | La zona solo guarda nombre, orden y personal (`ses/infrastructure/redis/RedisZoneRepository.ts:12-18`) | `c814c04`, `6cbeead` |
| 12 | Manifest de la PWA: `id`, `scope` e iconos de 512 px | parcial | Solo hay un icono de 192 px, declarado "any maskable" (`apps/client-pwa/public/manifest.json`) | `36edc38` |
| 13 | Clientes Prisma fuera de git | falta | 40 archivos generados versionados en identity y catalog | `5b6daa8` |
| 14 | Detalles menores: reloj fijo en `kds.test.tsx`, `autoComplete` en los campos de contraseña, órdenes de ejemplo en el seed | falta | `kds.test.tsx:524` usa la hora real; ningún campo tiene `autoComplete` | `87d4fde`, `46a1dad`, `d7c6547` |

Los puntos 1 a 13 son trabajo con valor propio; el 6 y el 7 van juntos. El 14 se reparte entre los PR que tocan esos archivos.

### Ya resuelto de otra forma

| Parte del PR 3 | En `main` |
|---|---|
| Subida de archivos a través del gateway | `gw/proxy/httpProxy.ts:37-39` |
| Monitores con las 3 columnas del panel | `admin/app/(terminal)/monitor/page.tsx` reutiliza la página de cocina |
| Cada terminal abre solo su pantalla | `admin/lib/auth/roles.ts:74` |
| Gestión de mesas en página propia (`/mesas/gestion`) | Modo gestión en `/dashboard` (decisión Q3) |
| Postgres y Redis en el CI | `pnpm test:hardening` levanta los suyos (`.github/workflows/ci.yml`) |

### Descartable

- **`KdsRail`:** en el propio PR 3 ninguna pantalla lo usa.
- **Que el gateway acepte `x-session-id` del cliente:** contradice la decisión H2.
- **Otros permisos del PR 3** (mesero con reservas, caja moviendo mesas): contradicen la matriz aprobada el 2026-11-30.
- **Archivos de trabajo:** `second-brain/`, `.codex/hooks.json`, `.claude/settings.json`, `.team/watch-team.py`, las maquetas de `.impeccable/`, `*.tsbuildinfo` y la página `/dev/componentes`.

## Orden propuesto

Cada entrega es un PR desde `origin/main`. "Copiar" es llevar los archivos nuevos del PR 3; "rehacer" es escribir el cambio en el código actual con el PR 3 como referencia. Los tests de contrato van en `test-real/`, no en `test/contract/`.

| Orden | Entrega | Puntos | Tamaño | Riesgo | Migración | Depende de | Cómo traerla |
|---|---|---|---|---|---|---|---|
| 1 | `monitor-nombre-mesa` | 1 | S | bajo | no | D1 | Rehacer: permitir MONITOR en gateway y session, y actualizar la matriz y su test |
| 2 | `modal-base-y-clave` | 2, 8 (parte) | M | medio | no | — | Copiar `Modal`, `BottomSheet` y `useModalLock`; rehacer el diálogo de contraseña y los 5 modales sin Escape. Añade `framer-motion` |
| 3 | `baja-mesa-reservas` | 3 | M | medio: scripts de Redis | no | — | Rehacer. Conservar el código `TABLE_HAS_ACTIVE_RESERVATION` de `main` |
| 4 | `caja-lista-mesas` | 4 | S | bajo | no | coordinar con `extras-en-caja` | Aplicar `d7cf54d`: solo choca la ubicación de un test |
| 5 | `ventas-del-dia` | 5 | M | medio: cifras de dinero | no; el índice ya existe | — | Copiar dominio, repositorio y tarjeta; rehacer rutas y permisos. Usar `RESTAURANT_TIMEZONE`, no la zona del navegador |
| 6 | `ruta-del-plato` | 6, 7 | M | bajo | no | D2; después de 4 | Aplicar `f9b0d60` (sin conflictos de texto); rehacer la parte de caja |
| 7 | `manifest-pwa` | 12 | S | bajo | no | — | Aplicar `36edc38` (sin conflictos) |
| 8 | `prisma-fuera-de-git` | 13 | M | medio: build, Docker y CI | no | sin otras ramas de Prisma abiertas | Rehacer scripts y Dockerfiles. Va antes de las migraciones |
| 9 | `foto-de-perfil` | 10 | M | bajo | identity: `avatarUrl`, opcional | D5; 2 y 8 | Copiar `Avatar` y `avatarUrl.ts`; rehacer Ajustes |
| 10 | `modales-restantes` | 8 (resto) | L, en 2 tandas: panel y PWA | medio: muchas pantallas | no | 2; unir con `teclado-y-lectores` | Rehacer archivo por archivo |
| 11 | `moneda-por-restaurante` | 9 | L | medio: precios en todas las pantallas | identity: `currency` y `locale`, con valor por defecto | D4; 5 y 8 | Copiar `formatMoney` y los proveedores; rehacer las pantallas (13 conflictos) |
| 12 | `espacios-api` | 11 (parte) | M | bajo | no, va en Redis | D5 | Copiar `floorplan/` con sus tests y aplicar la validación en session |
| 13 | `espacios-editor` | 11 (resto) | M | medio: arrastre táctil sin probar | no | 12 | Copiar la página `/mesas/espacios` tras su flag |

### Criterios de aceptación

Todas: test en rojo antes, y batería, build, tsc, lint, `check:a4` y `test:hardening` en verde.

1. **`monitor-nombre-mesa`:** con usuario MONITOR, `GET /v1/tables` da 200 y la tarjeta muestra la etiqueta real; crear, editar y borrar mesas sigue dando 403.
2. **`modal-base-y-clave`:** mesero, caja y monitor cambian su contraseña desde su terminal; con la clave actual errónea ven el error. Los modales de Ajustes y mesero cierran con Escape, retienen el foco y lo devuelven al cerrar.
3. **`baja-mesa-reservas`:** una reserva activa de hace más de 2 horas no impide borrar la mesa; una futura da 409. Crear una reserva y borrar la mesa a la vez nunca deja una reserva activa en una mesa borrada (Redis real).
4. **`caja-lista-mesas`:** si la primera petición responde después de la segunda, se ve la segunda. Una mesa con dos sesiones sale una vez y permite elegir sesión.
5. **`ventas-del-dia`:** total, tickets y promedio coinciden con los pagos del día en Postgres, incluidos los casos cercanos a medianoche. Admin y gerente 200; el resto 403; sin datos de otro restaurante.
6. **`ruta-del-plato`:** cocina, bar y caja muestran la etapa actual y sus horas. CASHIER lee el historial (200); un comensal de otra mesa, 403.
7. **`manifest-pwa`:** tiene `id`, `scope` e iconos de 192 y 512 px, normales y maskable, con el tamaño real declarado.
8. **`prisma-fuera-de-git`:** un clon limpio instala, compila y pasa los tests; las imágenes Docker arrancan; `git status` queda limpio tras compilar.
9. **`foto-de-perfil`:** admin sube, cambia y quita una foto; una URL externa da 400; sin foto salen las iniciales.
10. **`modales-restantes`:** no queda ningún `aria-modal` montado a mano en `admin` ni `pwa`; cada diálogo tiene nombre accesible.
11. **`moneda-por-restaurante`:** cambiar a USD se refleja en panel y PWA; los restaurantes actuales siguen igual; un código inválido da 400.
12. **`espacios-api`:** un polígono válido se guarda y se lee; uno que se cruza o se solapa da 422 con código; las zonas sin polígono siguen funcionando.
13. **`espacios-editor`:** crear, mover y guardar un espacio con ratón, teclado y pantalla táctil; con el flag apagado no aparece.

## Secretos de GitGuardian

Los dos avisos son el mismo incidente, el 16048121.

| Dónde | ¿Real? | ¿Sigue en la rama? | ¿En `main`? |
|---|---|---|---|
| `.github/workflows/ci.yml:21`, commit `a3c3c78` | No: clave de prueba de un Postgres desechable | Solo en el historial; `a18aa29` la quitó | El commit no está en `main` |
| `.github/workflows/ci.yml:66`, commit `a3c3c78` | No: la misma | Igual | Igual |

- **La misma clave de prueba sí está en `main` y en su historial,** por ejemplo en `scripts/test-hardening.mjs:238-240` y `ord/config/index.ts:11`.
- El incidente ya se marcó como credencial de prueba (`Decisiones/2026-12-04-publicacion-y-gitguardian.md`).
- **Para los PR nuevos:** no traer el commit `a3c3c78`, para que el aviso no reaparezca.
- Busqué además claves de AWS, Google, GitHub y `sk-`, y claves privadas, en los commits propios del PR 3 (sin `brain/`): ninguna.

## Dudas de producto

| # | Pregunta | Recomendación |
|---|---|---|
| D1 | ¿El monitor puede leer la lista de mesas para mostrar sus nombres? Hoy la matriz aprobada lo prohíbe | Sí, solo lectura |
| D2 | ¿Caja puede ver el historial de una orden? Se aprobó el 2026-11-18 en la cola de ideas, pero la matriz posterior no lo incluye | Sí |
| D3 | ¿El comensal debe ver la demora que informa cocina? `main` la muestra (`pwa/components/cart/OrderConfirmationCard.tsx:198`); el PR 3 la ocultaba | Dejarla como está |
| D4 | ¿Habrá restaurantes que cobren en otra moneda? La facturación actual es solo en COP | Aplazarlo hasta que exista uno |
| D5 | ¿Siguen interesando la foto de perfil y el editor de espacios? | Sí, al final |
| D6 | ¿Fusionar STAFF con Mesero, como hacía el PR 3? La decisión posterior (Q5) lo conserva | No, mantener Q5 |

## Antes de cerrar el PR o borrar la rama

En la rama hay 97 archivos de `brain/` que no están en `main` ni en la carpeta local. El más útil es `brain/Backlog/ideas.md`, la cola de ideas del usuario. Conviene copiar al menos ese archivo.
