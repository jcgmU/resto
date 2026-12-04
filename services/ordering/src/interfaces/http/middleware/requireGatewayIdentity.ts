import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../../../config';

export interface GatewayAuth {
  tenantId: string;
  role?: string;
  userId?: string;
  sessionId?: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: GatewayAuth;
    }
  }
}

const EXPLICIT_SESSION_ROLES = ['ADMIN', 'MANAGER', 'STAFF', 'WAITER'];

export function requireGatewayIdentity(req: Request, res: Response, next: NextFunction) {
  let tenantId = req.headers['x-tenant-id'] as string;
  let role = req.headers['x-user-role'] as string;
  let userId = req.headers['x-user-id'] as string;
  const headerSessionId = req.headers['x-session-id'] as string | undefined;
  const querySessionId =
    typeof req.query?.sessionId === 'string' && req.query.sessionId.trim() !== ''
      ? req.query.sessionId.trim()
      : undefined;
  const bodySessionId =
    req.body && typeof req.body.sessionId === 'string' && req.body.sessionId.trim() !== ''
      ? req.body.sessionId
      : undefined;
  let sessionId: string | undefined;

  // Inspect Authorization header or x-guest-token if present
  const authHeader = (req.headers['authorization'] as string) || (req.headers['x-guest-token'] as string);
  let tokenClaims: any = null;
  if (authHeader) {
    const rawToken = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : authHeader;
    try {
      tokenClaims = jwt.verify(rawToken, config.jwtSecret) as any;
    } catch {
      // Si el token es inválido pero hay headers gateway, continuamos; de lo contrario se manejará
    }
  }

  if (tokenClaims) {
    tenantId = tenantId || tokenClaims.tenantId;
    role = role || tokenClaims.role;
    userId = userId || tokenClaims.userId || tokenClaims.sub;
  }

  const normalizedRoleUpper = (role || tokenClaims?.role || 'guest').trim().toUpperCase();
  const canUseExplicitSession = EXPLICIT_SESSION_ROLES.includes(normalizedRoleUpper);
  const isGuest = normalizedRoleUpper === 'GUEST';
  const isCartRoute = req.path.startsWith('/cart');
  const isCheckoutRoute = req.path.startsWith('/checkout');

  if (!canUseExplicitSession && !isGuest) {
    // H2: CASHIER, MONITOR, CUSTOMER (y cualquier rol no autorizado para sesión explícita)
    // no pueden operar /cart* ni fijar sesión explícita (x-session-id, query.sessionId o body.sessionId fuera de /checkout)
    if (isCartRoute || headerSessionId || querySessionId || (!isCheckoutRoute && bodySessionId)) {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'No está autorizado para fijar una sesión explícita u operar el carrito',
        },
      });
    }
  }

  if (tokenClaims) {
    if (canUseExplicitSession) {
      sessionId = headerSessionId || bodySessionId || querySessionId || tokenClaims.sessionId;
    } else if (isGuest) {
      const explicitSessionId = headerSessionId || bodySessionId || querySessionId;
      if (tokenClaims.sessionId && explicitSessionId && explicitSessionId !== tokenClaims.sessionId) {
        return res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'No está autorizado para operar en una sesión distinta a la asignada en su token',
          },
        });
      }
      sessionId = tokenClaims.sessionId || headerSessionId;
    }
  } else {
    const tokenSessionHeader = req.headers['x-token-session-id'] as string | undefined;
    if (canUseExplicitSession) {
      sessionId = headerSessionId || bodySessionId || querySessionId;
    } else if (isGuest) {
      const explicitSessionId = headerSessionId || bodySessionId || querySessionId;
      if (tokenSessionHeader && explicitSessionId && tokenSessionHeader !== explicitSessionId) {
        return res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'No está autorizado para operar en una sesión distinta a la asignada en su token',
          },
        });
      }
      sessionId = headerSessionId;
    }
  }

  if (!tenantId) {
    return res.status(401).json({
      error: { code: 'TENANT_REQUIRED', message: 'Falta cabecera x-tenant-id' },
    });
  }

  req.auth = {
    tenantId,
    role: normalizedRoleUpper.toLowerCase(),
    userId,
    sessionId,
  };

  // Rutas de carrito requieren sesión activa del guest o sesión explícita provista por A/M/S/W
  if (isCartRoute && !req.auth.sessionId) {
    return res.status(401).json({
      error: { code: 'SESSION_REQUIRED', message: 'Sesión requerida para operaciones de carrito' },
    });
  }

  next();
}

