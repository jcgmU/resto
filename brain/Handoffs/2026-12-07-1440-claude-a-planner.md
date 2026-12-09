---
de: claude
para: planner
tipo: objetivo
estado: hecho
hilo: tarjetas-estado
ronda: 1
creado: 2026-12-07T14:40:00
criterios_de_aceptacion:
  - "StatusCard y su CSS quedan igual que en origin/feat/roles-y-monitor (blob difuminado, una vuelta de 4 s que queda arriba a la izquierda, color por estado, variante de progreso, reduced-motion)"
  - "La usan los mismos sitios que en esa rama: resumen y mesas del panel (TableCard incluida), terminal de mesero, tarjetas de cocina, ventas del dia y confirmacion de pedido en la PWA"
  - "Al pasar una mesa a ocupada se ve la animacion (comprobado en navegador, no solo en tests)"
  - "No cambia nada mas: ni permisos, ni textos, ni comportamiento de main"
  - "Informe aparte con las demas diferencias VISUALES entre esa rama y main que sigan fuera, sin implementarlas"
  - "Test en rojo antes; bateria, build, tsc, lint, check:a4 y test:hardening (TZ=UTC) en verde"
referencias:
  - "origin/feat/roles-y-monitor: packages/ui-components/src/bento/StatusCard.tsx y bento.css (origen 46a1dad)"
---

# objetivo - tarjetas-estado - ronda 1

El usuario esta molesto: el diseno de tarjetas ya consolidado quedo fuera de main y nuestro inventario de recuperar-pr3 no lo listo. Hay que recuperarlo tal como estaba. Copiar, no reinterpretar. Si algo no se puede llevar igual, bloqueo para claude; no lo sustituyas por tu cuenta.

Rama nueva fix/tarjetas-estado desde feat/ventas-del-dia (668f644, PR 14 sin fusionar) para incluir sus tarjetas. Sin push ni PR. Sin dependencias nuevas. Conserva el credito en el CSS: From Uiverse.io by dylanharriscameron (https://uiverse.io/dylanharriscameron/stupid-mole-90), MIT License.

Aviso: la demo del usuario esta corriendo desde C:/Users/jcgm1/Projects/resto-integracion (puertos 3000, 3001, 4000, 5432, 6379, stack docker resto-int). No la apagues ni toques sus contenedores o datos. Trabajar ahi la actualiza en vivo; deja la rama compilada (paquetes incluidos) para que no quede rota.
