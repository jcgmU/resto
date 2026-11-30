# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Personal del restaurante en servicio operativo (`ADMIN`, `MANAGER`, `WAITER`, `CASHIER`, `MONITOR` de cocina/bar y `STAFF` legado acotado) y comensales que acceden a la carta digital e interactúan directamente desde sus teléfonos móviles escaneando el código QR de su mesa, sin crear cuenta.

## Product Purpose

Restaurante OS es una plataforma integral multi-tenant de gestión y operación gastronómica en tiempo real. Su propósito es coordinar sin fricción todo el ciclo de atención del restaurante: apertura y asociación de mesas, pedidos digitales directos o asistidos por mesero, despacho y semaforización en cocina/bar mediante KDS, control de equipo por roles y cierre de cuenta con cobro en caja. El éxito se define por velocidad de rotación, cero pérdida de comandas y una experiencia clara y consistente para comensales y personal.

## Positioning

Sistema operativo unificado para restaurantes con sesiones ancladas a mesa física mediante QR (sin obligar a descargas de apps), monitor de cocina y bar reactivo con cálculo dinámico de tiempos de preparación y retraso (SLA), soporte dual para modalidad híbrida y solo-meseros, gestión por lotes de mesas con QR rotables y tratamiento contable exacto en pesos colombianos (COP entero sin decimales).

## Operating Context

- **Comensal (Client PWA)**: Dispositivos móviles (375px–390px viewport), escaneo de QR en mesa, navegación ágil de categorías, selección de modificadores, carrito colaborativo con protección de concurrencia, llamado de mesero y solicitud de cuenta.
- **Cocina y Bar (KDS / Monitor)**: Pantalla fija o tableta en área de producción; tarjetas de comandas semaforizadas por SLA (verde/amarillo/rojo), ruteo por destino de categoría (`kitchen`/`bar`), alertas sonoras de nuevos pedidos y despacho de órdenes.
- **Caja y Administración (Admin Dashboard)**: Terminales de escritorio o tabletas de salón (1024px–1440px viewport); vista unificada "Resumen y Mesas" (`/dashboard`, con `/mesas` redirigiendo a `/dashboard`), plano visual interactivo de mesas y zonas con **Modo gestión** para operaciones por lote, control de reservas, terminal de cobro (checkout con liberación inmediata de mesa y resguardo de órdenes pendientes), catálogo, gestión de equipo y ajustes de tenant (modo de operación, SLA objetivo y facturación simple/DIAN).

## Capabilities and Constraints

- **Capacidades**:
  - Ciclo de vida estricto de sesión: `active` -> `billRequested` -> `closed`.
  - Mesas y zonas en "Resumen y Mesas" (`/dashboard`): crear, editar y eliminar una a una o en lote (por prefijo o lista personalizada, con zona y capacidad obligatorias) desde el **Modo gestión** (`ADMIN`/`MANAGER`); baja lógica (`active`/`inactive`/`deleted`) protegida contra eliminación si hay sesión activa o reserva vigente (409); QR por mesa con rotación atómica (`POST /v1/tables/:id/qr/rotate`).
  - Gestión de equipo y cuentas (`/ajustes`): listar miembros, crear colaboradores con contraseña inicial obligatoria (≥8 caracteres) para `MANAGER`, `WAITER`, `CASHIER` y `MONITOR` (cocina/bar), editar nombre/rol/tipo de monitor, activar o desactivar cuentas (`ACTIVE`/`DISABLED`), restablecer contraseñas y cambiar la contraseña propia; solo lectura para `MANAGER` y solo "Mi contraseña" para `STAFF`.
  - Terminal de meseros con apertura asistida de mesa (`staff-open`).
  - KDS en vivo con tiempos estimados (`estimatedPrepMinutes` + `delayMinutes`) y ruteo cocina/bar.
  - Checkout centralizado en caja (efectivo/tarjeta) con protección de concurrencia, bloqueo por órdenes sin entregar (override solo `ADMIN`/`MANAGER`), facturación simple o DIAN vía Moca y liberación de mesa.
  - Multi-tenant con configuración aislada, rutas protegidas por rol JWT y funcionalidades futuras protegidas tras `<FeatureGuard>` con marcador "Próximamente".
- **Restricciones Técnicas y de Dominio**:
  - Formato monetario obligatorio: COP entero sin decimales (`formatCOP`).
  - Objetivos táctiles mínimos: 44px (`var(--bento-touch-target)`).
  - Cero valores hexadecimales huérfanos fuera del sistema de tokens Bento (`pnpm check:a4`).
  - Ninguna alteración a servicios de backend (`services/`) durante iteraciones de diseño.
  - Idioma: Español de Colombia (`es-CO`), sin exponer enums técnicos crudos ni IDs internos en la interfaz.

## Brand Commitments

- **Identidad Visual**: Línea "Suite" como único sistema de diseño definitivo, basado en neumorfismo pastel sobre fondos neutrales cálidos (`#d0d3d6` en Admin, `#f2f4f5` en PWA).
- **Arquitectura Admin**: `PanelShell` con rail lateral flotante oscuro (`#1d1f22`), panel interior de navegación con etiquetas textuales y tarjetas translúcidas con blur y bordes suaves.
- **Tipografía**: Bricolage Grotesque (titulares con peso light) y DM Sans (cuerpo de texto y controles).
- **Semáforo de Estados**: Libre (`#8fbf95`), Reservada/Aviso (`#dcc98a`), Ocupada (`#e0a6a6`).
- **Contraste**: Cumplimiento riguroso de WCAG 2.1 AA en todas las combinaciones de estado y texto.

## Evidence on Hand

- Documentación de arquitectura y ADRs en `01_Arquitectura/` y `brain/Decisiones/`.
- Especificación de tokens en `packages/ui-components/src/bento/`.
- Prototipo interactivo de referencia en `brain/Referencias/restaurante_os_interactive_suite.tsx`.
- Suites de pruebas automatizadas unitarias, de contrato (`test:hardening`) y E2E en `brain/Equipo/Verificacion.md`.

## Product Principles

1. **Lo urgente primero**: lo que requiere acción inmediata (llamadas de servicio, cuentas solicitadas, pedidos demorados respecto al SLA) se destaca antes que los totales.
2. **Solo datos reales**: lo que no tiene respaldo real del backend se omite o va protegido tras `<FeatureGuard>` como "Próximamente"; nunca se fabrican cifras ni datos de ejemplo.
3. **Operación sin fricción**: diseñado para el ritmo acelerado del servicio en restaurante, minimizando pasos y confirmaciones redundantes; el comensal nunca necesita crear cuenta.
4. **Claridad sobre adorno y lenguaje de restaurante**: legible de reojo en laptop y tablet, usando lenguaje operativo (mesas, cuenta, cocina, turno) en lugar de jerga técnica.
5. **Consistencia de tokens**: la línea Suite es la autoridad visual única e inmutable; no se permiten estilos ad-hoc ni variaciones arbitrarias.
6. **Resiliencia en sala**: tolerancia a desconexiones transitorias, protecciones de concurrencia en cobro/carrito y preservación garantizada del estado de las comandas y sesiones.

## Accessibility & Inclusion

- Contraste de texto y elementos interactivos conforme a WCAG 2.1 AA (≥4.5:1 texto regular, ≥3:1 texto grande).
- Áreas táctiles de al menos 44x44px en todos los botones e inputs interactivos en PWA y Admin.
- Soporte para lectores de pantalla con roles ARIA semánticos en KDS, modales y alertas de servicio.
