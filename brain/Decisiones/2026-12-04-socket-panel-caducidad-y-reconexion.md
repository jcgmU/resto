# Socket del panel: caducidad y reconexión

- **Fecha:** 2026-12-04
- **Estado:** aceptado por claude (hilo `panel-tiempo-real`, `fb8a4d1`, PR #6 fusionado). El límite de 15 minutos de la opción A consta en el reporte `aprobado` al usuario.

## Contexto

El panel seguía "En vivo" aunque se cortara la conexión entre el gateway y ordering, y el socket seguía entregando datos con el token caducado.

## Decisión

1. El gateway conecta con ordering antes de aceptar al panel y lo desconecta si ordering se cae.
2. Ordering corta el socket al caducar el token. El panel renueva y se reconecta solo (`apps/admin-dashboard/src/lib/realtime.ts`).
3. **Opción A:** un empleado desactivado o con otro rol puede recibir datos con sus permisos anteriores hasta 15 minutos, lo que dura su token. La revocación inmediata (B) queda fuera: identity no usa Redis y habría que cambiar también el gateway.
4. Al renovar, solo las respuestas 400, 401 y 403 cierran la sesión del panel. Un fallo de red la conserva.
