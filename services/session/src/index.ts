import { createSessionApp } from './app';
import { requireInternalSharedSecret } from './config/requireInternalSharedSecret';

const app = createSessionApp();
const PORT = process.env.PORT || 4003;

if (process.env.NODE_ENV !== 'test') {
  requireInternalSharedSecret();
  app.listen(PORT, () => {
    console.log(`Session service running on port ${PORT}`);
  });
}
