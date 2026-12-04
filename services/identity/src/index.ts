import { createIdentityApp } from './app';
import { requireInternalSharedSecret } from './config/requireInternalSharedSecret';

const app = createIdentityApp();
const PORT = process.env.PORT || 4001;

if (process.env.NODE_ENV !== 'test') {
  requireInternalSharedSecret();
  app.listen(PORT, () => {
    console.log(`Identity Service running on port ${PORT}`);
  });
}
