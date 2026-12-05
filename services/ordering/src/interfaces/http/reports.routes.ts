import { Router } from 'express';
import { GetTodaySales } from '../../application/GetTodaySales';

const ALLOWED_REPORT_ROLES = ['admin', 'manager'];

export function createReportsRouter(getTodaySales: GetTodaySales): Router {
  const router = Router();

  router.get('/sales/today', async (req, res, next) => {
    try {
      if (!req.auth?.tenantId) {
        return res.status(401).json({
          error: { code: 'TENANT_REQUIRED', message: 'Identidad requerida' },
        });
      }

      const normalizedRole = req.auth.role?.trim().toLowerCase();
      if (!normalizedRole || !ALLOWED_REPORT_ROLES.includes(normalizedRole)) {
        return res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'Acceso denegado' },
        });
      }

      const summary = await getTodaySales.execute(req.auth.tenantId);
      return res.json(summary);
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
