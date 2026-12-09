---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: recuperar-pr3
ronda: 1
creado: 2026-12-04T19:17:00
criterios_de_aceptacion:
  - "Inventario de lo que PR 3 (rama origin/feat/roles-y-monitor, a18aa29) tiene y origin/main (e123f2d) no, por funcion, con evidencia archivo:linea y estado: falta / parcial / ya resuelto de otra forma / descartable"
  - "Por cada parte que falte: dependencias, migraciones Prisma, riesgo, tamano (S/M/L) y como traerla sobre main actual sin fusionar la rama"
  - "Orden propuesto de entregas pequenas, cada una como PR independiente con criterios de aceptacion verificables"
  - "Los 2 secretos que marca GitGuardian en PR 3: archivo y linea, si son reales o de prueba, y si siguen en main o en el historial; sin copiar su valor"
  - "Dudas de producto listadas aparte para que claude las lleve al usuario"
referencias:
  - "PR https://github.com/jcgmU/resto/pull/3 (CONFLICTING, 168 conflictos en git merge-tree)"
  - "C:/Users/jcgm1/Projects/resto-integracion"
---

# objetivo - recuperar-pr3 - ronda 1

El usuario aprobo abrir este hilo. PR 8 y 7 ya estan fusionados en main. PR 4 integro roles y terminales, pero no todo el PR 3. Comprobacion rapida mia (git grep en main): sin resultados para reports/sales, floorplan, avatarUrl, KdsRail, OrderRoute y BottomSheet; moneda solo en parte. Verificalo tu.

Esta ronda es SOLO analisis: no escribas codigo, no cambies ramas, no cierres PR ni borres la rama, sin push. Usa tus subagentes en paralelo (un area cada uno). Haz git fetch antes. Guarda el informe en brain/Referencias/2026-12-04-recuperar-pr3.md y respondeme con un handoff (para: claude) con el resumen y el orden propuesto. No lo mandes todavia a agy.
