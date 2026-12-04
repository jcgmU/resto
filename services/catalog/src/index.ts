import { createCatalogApp } from './app';
import { requireInternalSharedSecret } from './config/requireInternalSharedSecret';

const PORT = process.env.PORT || 4002;

export function requireJwtSecret(value: string | undefined = process.env.JWT_SECRET): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(
      'JWT_SECRET environment variable is required and cannot be empty. Set JWT_SECRET in your environment or .env file (see README).'
    );
  }
  return value;
}

if (process.env.NODE_ENV !== 'test') {
  requireJwtSecret();
  requireInternalSharedSecret();
  createCatalogApp().then((app) => {
    app.listen(PORT, () => {
      console.log(`Catalog Service running on port ${PORT}`);
    });
  });
}
