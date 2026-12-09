# Verificacion - entrega 4 ruta-del-plato (c5423a7) - APROBADA

Clon limpio `resto-build-ruta-c5423a7` (logs en `resto-logs-claude-c5423a7`).
- Planner: install, prisma generate, build, tsc, lint, check:a4 en verde; `pnpm -r run test` 173/173 suites, 1613/1613; rojos E+F (7 de 31), B (1 de 3), A (2 de 2) confirmados.
- Claude: `TZ=UTC pnpm test:hardening` en verde (exit 0, E2E 7/7, "ALL TESTS PASSED GREEN") con Docker arriba.
- `ordering` reconstruido desde c5423a7 (config-hash previo coincidia con el contenedor); gateway healthy en :4000.
- Demo movida a `resto-build-ruta-c5423a7` (panel :3000, PWA :3001).
- Navegador (ADMIN): KDS muestra la ruta en las tarjetas (Recibido > En cocina > Listo > Entregado); en caja, el pedido de Mesa VIP 1 muestra "Ver ruta" y al abrirlo la ruta con "Ocultar ruta".
- No comprobado en navegador: sesion como CAJERO (cubierto por role_matrix real en hardening: CASHIER en /history = 200 en su tenant).
- Matriz de roles linea 99 ya actualizada.
- Dato de prueba: pedido nuevo en Mesa VIP 1 (58.000, Bife de Chorizo); la demo conserva ademas los pedidos de dias anteriores.
