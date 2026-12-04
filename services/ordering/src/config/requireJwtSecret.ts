export function validateJwtSecret(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(
      'JWT_SECRET environment variable is required and cannot be empty. Set JWT_SECRET in your environment or .env file (see README).'
    );
  }
  return value;
}

export function requireJwtSecret(): string {
  return validateJwtSecret(process.env.JWT_SECRET);
}
