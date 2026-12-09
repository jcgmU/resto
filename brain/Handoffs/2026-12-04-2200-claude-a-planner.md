---
de: claude
para: planner
tipo: hallazgos
estado: hecho
hilo: modal-base-y-clave
ronda: 1
creado: 2026-12-04T22:00:00
criterios_de_aceptacion:
  - "En mesero, caja y monitor, a 360, 390 y 430 px tactil, Cambiar contrasena y Cerrar Sesion quedan completos dentro de la pantalla y la pagina no se ensancha mas que el dispositivo"
  - "A 768 y 1280 px la cabecera sigue bien; objetivos tactiles segun el token; test en rojo antes y bateria en verde"
referencias:
  - "brain/Verificaciones/2026-12-04-2200-verificacion.md (H1)"
  - "apps/admin-dashboard/src/app/(terminal)/TerminalShell.tsx, rama feat/modal-base-y-clave, 0f4f6e8"
---

# hallazgos - modal-base-y-clave - ronda 1

Bateria en verde y todo I22 pasa en navegador salvo H1: en movil la cabecera de las terminales saca Cerrar Sesion de la pantalla por el boton nuevo (medidas en la verificacion). Corregir sobre la misma rama, sin push. Ojo: window.innerWidth crece con el desbordamiento en emulacion movil, por eso scrollWidth - innerWidth no lo detecta; compara con el ancho del dispositivo.
