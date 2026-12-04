import { app } from './app';
import { requireInternalSharedSecret } from './config/requireInternalSharedSecret';

const PORT = process.env.GATEWAY_PORT || 4000;

if (process.env.NODE_ENV !== 'test') {
  requireInternalSharedSecret();
  app.listen(PORT, () => {
    console.log(`Gateway running on port ${PORT}`);
  });
}
