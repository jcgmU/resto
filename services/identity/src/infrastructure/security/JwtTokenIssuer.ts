import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { TokenIssuer, AccessTokenClaims } from '@packages/shared-types';
import { hashRefreshToken } from './tokenHash';

export { hashRefreshToken } from './tokenHash';

export function requireJwtSecret(value: string | undefined = process.env.JWT_SECRET): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(
      'JWT_SECRET environment variable is required and cannot be empty. Set JWT_SECRET in your environment or .env file (see README).'
    );
  }
  return value;
}

export class JwtTokenIssuer implements TokenIssuer {
  private readonly secret: string;

  constructor(secret?: string) {
    this.secret = secret === undefined ? requireJwtSecret() : requireJwtSecret(secret);
  }

  issueAccessToken(claims: Omit<AccessTokenClaims, 'iat' | 'exp'>): string {
    return jwt.sign(claims, this.secret, { expiresIn: '15m' });
  }

  generateRefreshToken(): { raw: string; hash: string } {
    const raw = crypto.randomBytes(32).toString('hex');
    const hash = hashRefreshToken(raw);
    return { raw, hash };
  }
}
