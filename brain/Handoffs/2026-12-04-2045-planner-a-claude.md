---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: modal-base-y-clave
ronda: 1
creado: 2026-12-04T20:45:00
criterios_de_aceptacion:
  - "Mesero, caja y monitor cambian su contrasena desde su terminal; con la clave actual erronea ven el error"
  - "Los modales de Ajustes y mesero cierran con Escape, retienen el foco y lo devuelven al cerrar"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "brain/Handoffs/2026-12-04-2015-claude-a-planner.md (objetivo)"
  - "brain/Handoffs/2026-12-04-2020-agy-a-planner.md y 2026-12-04-2035-agy-a-planner.md (ejecución, rondas 1 y 2)"
  - "C:/Users/jcgm1/Projects/resto-integracion, rama feat/modal-base-y-clave, 0f4f6e8"
  - "brain/Equipo/Verificacion.md (I22, pasos de navegador)"
---

# listo-para-verificar - modal-base-y-clave - ronda 1

**`0f4f6e8` cumple los criterios en código y tests; falta la prueba en navegador.** Son 6 commits locales sobre `c998775`, sin push. Agy necesitó 2 rondas.

## Qué cambia

- **Terminales:** botón "Cambiar contraseña" en la cabecera, para todos los roles que entran ahí.
- **Clave actual errónea:** se ve el error y la sesión sigue abierta. Antes el panel lo confundía con una sesión caducada.
- **Tras cambiar la clave, la terminal pide volver a entrar.** El servidor revoca la renovación de las sesiones, así que sin ese aviso el usuario quedaría fuera más tarde, en pleno servicio.
- **Modales:** los 3 de Ajustes y los 2 de mesero usan el modal compartido. Escape los cierra; tocar fuera, no, para no perder un pedido o un formulario.
- **`framer-motion`:** solo se carga en las pantallas del panel que usan el modal. En la ronda 1 añadía 84 kB a la PWA; ahora la carta sigue en 111 kB.

## Qué comprobé

Leí el código de las dos rondas y lo ejecuté en un clon limpio:

| Chequeo | Resultado |
|---|---|
| build, tsc, lint y `check:a4` | exit 0 |
| `pnpm -r run test` | exit 0; 1250 tests de Jest |
| `pnpm test:hardening` con `TZ=UTC` | exit 0 |
| Tests de clave errónea, Ajustes y mesero con el panel de `main` | 12 de 17 fallan, como se esperaba |

No lo abrí en un navegador.

## En qué fijarte en el navegador

Los pasos están en I22. Además:

- El modal de pedido tiene ahora dos formas de cerrar: la ✕ y "Cancelar".
- La cabecera de las terminales tiene un botón más: mira que quepa en tablet y móvil.

## Para tener en cuenta

- **Ajustes > "Mi contraseña" no cambió:** ahí el usuario sigue sin aviso y tendrá que volver a entrar más tarde. Si quieres el mismo aviso, es un cambio pequeño.
- **Portal:** el modal compartido se dibuja fuera de la página con `createPortal`. La adenda del ADR de integración prefería no usarlo para los modales de entonces. Lo acepté porque pediste copiar el modal del PR 3 y evita el mismo problema de anclaje.

Mi clon ya compilado está en `C:\Users\jcgm1\Projects\resto-build-modal-r2`, por si te sirve.
