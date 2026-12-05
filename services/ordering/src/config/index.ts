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
  port: parseInt(process.env.ORDERING_PORT || '4004', 10),
  databaseUrl:
    process.env.ORDERING_DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/resto_ordering?schema=public',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379/1',
  catalogInternalUrl:
    process.env.CATALOG_INTERNAL_URL || 'http://localhost:4002/graphql',
  sessionInternalUrl:
    process.env.SESSION_INTERNAL_URL || 'http://localhost:4003',
  cartTtlSeconds: parseInt(process.env.CART_TTL_SECONDS || '14400', 10),
  cartPollIntervalMs: parseInt(process.env.CART_POLL_INTERVAL_MS || '5000', 10),
  serviceCallTtlSeconds: parseInt(process.env.SERVICE_CALL_TTL_SECONDS || '7200', 10),
  identityInternalUrl:
    process.env.IDENTITY_INTERNAL_URL ||
    process.env.IDENTITY_URL ||
    'http://localhost:4001',
  jwtSecret: requireJwtSecret(),
  restaurantTimezone: resolveRestaurantTimezone(process.env.RESTAURANT_TIMEZONE),
};
