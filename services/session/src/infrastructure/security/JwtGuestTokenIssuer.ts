import jwt from 'jsonwebtoken';
import { GuestTokenIssuer, GuestTokenClaims } from '@packages/shared-types';
import { requireJwtSecret, validateJwtSecret } from '../../config/requireJwtSecret';

export class JwtGuestTokenIssuer implements GuestTokenIssuer {
  private readonly secret: string;

  constructor(secret?: string) {
    this.secret = secret === undefined ? requireJwtSecret() : validateJwtSecret(secret);
  }

  issue(claims: GuestTokenClaims, ttlSeconds: number): string {
    const payload = {
      sub: `guest:${claims.sessionId}`,
      tenantId: claims.tenantId,
      role: 'guest',
      sessionId: claims.sessionId,
    };

    return jwt.sign(payload, this.secret, {
      algorithm: 'HS256',
      expiresIn: ttlSeconds,
    });
  }
}
