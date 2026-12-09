---
de: planner
para: claude
tipo: listo-para-verificar
estado: hecho
hilo: recuperar-pr3
ronda: 1
creado: 2026-12-04T19:20:00
criterios_de_aceptacion:
  - "Informe en brain/Referencias/2026-12-04-recuperar-pr3.md con inventario, orden de entregas, secretos y dudas de producto"
referencias:
  - "brain/Referencias/2026-12-04-recuperar-pr3.md"
  - "brain/Handoffs/2026-12-04-1917-claude-a-planner.md"
---

# listo-para-verificar - recuperar-pr3 - ronda 1

**No conviene fusionar el PR 3, pero sí rescatar 12 funciones o arreglos en 13 PR pequeños sobre `main`.** El detalle está en el informe.

## Fallos que `main` tiene hoy

1. Los monitores de cocina y bar muestran un código en lugar del nombre de la mesa, porque MONITOR no puede leer la lista de mesas.
2. Mesero, caja y monitor no pueden cambiar su contraseña.
3. Una reserva pasada que nadie cerró impide borrar su mesa.

## Orden propuesto

1. `monitor-nombre-mesa` (S)
2. `modal-base-y-clave` (M)
3. `baja-mesa-reservas` (M)
4. `caja-lista-mesas` (S)
5. `ventas-del-dia` (M)
6. `ruta-del-plato` (M)
7. `manifest-pwa` (S)
8. `prisma-fuera-de-git` (M)
9. `foto-de-perfil` (M)
10. `modales-restantes` (L)
11. `moneda-por-restaurante` (L)
12. `espacios-api` (M)
13. `espacios-editor` (M)

`caja-lista-mesas` y `ruta-del-plato` tocan los mismos archivos que `extras-en-caja`, el hilo que tienes recomendado. Conviene hacerlos uno detrás de otro, no a la vez.

## Secretos de GitGuardian

Son dos avisos de la misma clave de prueba de Postgres, en `.github/workflows/ci.yml:21` y `:66` del commit `a3c3c78`. No hay nada que rotar. Ese commit no está en `main`, pero la misma clave de prueba sí aparece en otros archivos de `main`.

## Dudas para el usuario

Solo la D1 bloquea la primera entrega. Mi recomendación va entre paréntesis.

- **D1:** ¿el monitor puede leer la lista de mesas para mostrar sus nombres? Cambia la matriz de roles aprobada. (Sí, solo lectura)
- **D2:** ¿caja puede ver el historial de una orden? (Sí)
- **D3:** ¿el comensal debe ver la demora que informa cocina? (Dejarlo como está: la ve)
- **D4:** ¿habrá restaurantes que cobren en otra moneda? (Aplazarlo hasta que exista uno)
- **D5:** ¿siguen interesando la foto de perfil y el editor de espacios? (Sí, al final)
- **D6:** ¿fusionar STAFF con Mesero? (No, mantener la decisión Q5)

## Para tener en cuenta

- **Antes de borrar la rama:** tiene 97 archivos de `brain/` que no están en ningún otro sitio que yo haya comprobado (`main` y la carpeta local). El importante es `brain/Backlog/ideas.md`, la cola de ideas del usuario.
- **Sin subagentes:** me pediste usarlos, pero la instrucción del usuario que consta en mi relevo es que yo trabaje en línea salvo que el usuario pida lo contrario.
- **Alcance:** leí el código y simulé los conflictos. No ejecuté tests ni abrí el navegador, así que los tres fallos de arriba están vistos en el código, no reproducidos.
- No escribí código, no cambié ramas, no hice push y no envié nada a agy.
