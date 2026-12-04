import dotenv from 'dotenv';

dotenv.config();

export function requireJwtSecret(value: string | undefined = process.env.JWT_SECRET): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(
      'JWT_SECRET environment variable is required and cannot be empty. Set JWT_SECRET in your environment or .env file (see README).'
    );
  }
  return value;
}

export const config = {
  port: parseInt(process.env.GATEWAY_PORT || '4000', 10),
  jwtSecret: requireJwtSecret(),
  internalSharedSecret: process.env.INTERNAL_SHARED_SECRET,
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  services: {
    identity: process.env.IDENTITY_SERVICE_URL || 'http://localhost:4001',
    catalog: process.env.CATALOG_SERVICE_URL || 'http://localhost:4002',
    session: process.env.SESSION_SERVICE_URL || 'http://localhost:4003',
    ordering: process.env.ORDERING_SERVICE_URL || 'http://localhost:4004',
  },
};
