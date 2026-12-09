---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: solape-espacios
ronda: 1
creado: 2026-12-07T16:30:00
criterios_de_aceptacion:
  - "Dos espacios identicos o superpuestos se rechazan con SPACE_OVERLAP en el servidor (422) y en la validacion en vivo del editor; incluye el caso sin ningun vertice estrictamente dentro ni cruce de lados"
  - "Crear espacio coloca el nuevo en un hueco libre, no encima de otro"
  - "Los espacios que solo comparten borde o esquina (adyacentes) se siguen aceptando"
  - "No se dana nada mas: los tests existentes de floorplan, session, gateway y editor pasan sin modificarlos; reglas de mesas sin cambios"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "packages/shared-types/src/floorplan/rules.ts (checkSpace, linea 481)"
  - "apps/admin-dashboard/src/app/(panel)/mesas/espacios/page.tsx (initialRectangle)"
  - "brain/Verificaciones (la de la entrega 3, 2b323fc)"
---

# objetivo - solape-espacios

El usuario ordeno corregirlo sin danar otras partes. Fallo heredado de a18aa29: checkSpace devuelve null con dos poligonos identicos [[0,0],[2,0],[2,2],[0,2]]; el PATCH responde 200 y Crear espacio apila el nuevo sobre el existente.

- Revisa tambien otras superposiciones que se escapen por la misma causa (por ejemplo, misma franja desplazada con lados colineales) y los poligonos concavos.
- Cambio minimo en la regla de solape; sin cambios visuales.
- Va despues de terminal-modificadores y antes de la entrega 4. session habra que reconstruirlo: lo hago yo.
