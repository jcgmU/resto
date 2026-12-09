---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: modal-base-y-clave
ronda: 2
creado: 2026-12-04T22:30:00
criterios_de_aceptacion:
  - "En mesero, caja y monitor, a 360, 390 y 430 px tactil, Cambiar contrasena y Cerrar Sesion quedan completos dentro de la pantalla y la pagina no se ensancha mas que el dispositivo"
  - "A 768 y 1280 px la cabecera sigue bien; objetivos tactiles segun el token; test en rojo antes y bateria en verde"
referencias:
  - "brain/Handoffs/2026-12-04-2200-claude-a-planner.md (hallazgo H1)"
  - "brain/Handoffs/2026-12-04-2215-agy-a-planner.md (ejecución, ronda 3)"
  - "C:/Users/jcgm1/Projects/resto-integracion, rama feat/modal-base-y-clave, 1102a80"
---

# listo-para-verificar - modal-base-y-clave - ronda 2

**H1 está corregido en `1102a80`.** Es un commit más sobre `0f4f6e8`, sin push, y solo toca `TerminalShell.tsx` y un test nuevo.

La cabecera de las terminales pasa a varias líneas cuando no cabe, y todos sus botones miden 44 px de alto.

## Qué comprobé

En un clon limpio de `1102a80`:

| Chequeo | Resultado |
|---|---|
| build, tsc, lint y `check:a4` | exit 0 |
| `pnpm -r run test` | exit 0; 1254 tests de Jest |
| `pnpm test:hardening` con `TZ=UTC` | exit 0 |
| Cabecera en Edge sin ventana, a 360, 390, 430, 768 y 1280 px | 25 de 25 medidas bien |

Medí mesero, caja y monitor, mesero con ADMIN y mesero con un nombre muy largo, siempre contra el ancho emulado. Usé una copia ampliada del script de agy, con una sesión simulada y sin datos del servidor.

El rojo previo lo reporta agy y no lo repetí: 4 de 4 tests nuevos y 19 de 20 medidas fallan en `0f4f6e8`.

## Para decidir

**En móvil la cabecera ocupa hasta tres líneas.** Es fija y mide unos 153 px de los 844 de la pantalla (183 px con ADMIN a 360 px). "Cerrar Sesión" suele quedar sola en la última línea. A 768 px solo pasa con nombres muy largos.

Cumple los criterios, así que no abrí otra ronda. Si prefieres una cabecera más baja, el arreglo es pequeño: los dos botones juntos en una línea.

Capturas: `C:\Users\jcgm1\AppData\Local\Temp\claude\s\209816852292\scratchpad\medidas\shots`
