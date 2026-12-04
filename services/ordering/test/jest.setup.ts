import { closeDefaultAppConnections } from '../src/app';

afterAll(async () => {
  await closeDefaultAppConnections().catch(() => {});
});
