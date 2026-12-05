import dotenv from 'dotenv';
import { requireJwtSecret } from './requireJwtSecret';
dotenv.config();

export { requireJwtSecret };

export const DEFAULT_RESTAURANT_TIMEZONE = 'America/Bogota';

export function resolveRestaurantTimezone(rawValue: string | undefined): string {
  if (rawValue === undefined) {
    return DEFAULT_RESTAURANT_TIMEZONE;
  }

  const timeZone = rawValue.trim();
  if (!timeZone) {
    throw new Error(
      `Invalid RESTAURANT_TIMEZONE: value cannot be empty. Provide a valid IANA timezone (default: ${DEFAULT_RESTAURANT_TIMEZONE}).`
    );
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
  } catch {
    throw new Error(
      `Invalid RESTAURANT_TIMEZONE: "${timeZone}" is not a valid IANA timezone (default: ${DEFAULT_RESTAURANT_TIMEZONE}).`
    );
  }

  return timeZone;
}

export const config = {
  PORT: parseInt(process.env.PORT || '4003', 10),
  SESSION_TTL_SECONDS: parseInt(process.env.SESSION_TTL_SECONDS || '3600', 10),
  PWA_BASE_URL: process.env.PWA_BASE_URL || 'http://localhost:3001',
  JWT_SECRET: requireJwtSecret(),
  REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379',
  IDENTITY_INTERNAL_URL: process.env.IDENTITY_INTERNAL_URL || process.env.IDENTITY_URL || 'http://localhost:4001',
  ORDERING_INTERNAL_URL: process.env.ORDERING_INTERNAL_URL || process.env.ORDERING_URL || 'http://localhost:4004',
  RESTAURANT_TIMEZONE: resolveRestaurantTimezone(process.env.RESTAURANT_TIMEZONE),
};
