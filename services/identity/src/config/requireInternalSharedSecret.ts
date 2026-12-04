/**
 * Validates that INTERNAL_SHARED_SECRET is configured and non-empty at service startup.
 */
export function requireInternalSharedSecret(): string {
  const value = process.env.INTERNAL_SHARED_SECRET;
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(
      'INTERNAL_SHARED_SECRET environment variable is required and cannot be empty. Set INTERNAL_SHARED_SECRET in your environment or .env file (see README).'
    );
  }
  return value;
}
