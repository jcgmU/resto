import { ensureEnvSecret } from './ensure-env-secret.mjs';

/**
 * Ensures JWT_SECRET is defined either in the provided env object or in `<rootDir>/.env`.
 * Never logs or returns the secret value.
 *
 * @param {{ rootDir: string, env?: Record<string, string | undefined> }} options
 * @returns {{ generated: boolean, source: 'env' | 'file' | 'generated' }}
 */
export function ensureJwtSecret({ rootDir, env = process.env } = {}) {
  return ensureEnvSecret({ name: 'JWT_SECRET', rootDir, env });
}
