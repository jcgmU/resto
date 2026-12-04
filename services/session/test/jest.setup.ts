import { closeDefaultSessionAppConnections } from '../src/app';

afterAll(async () => {
  await closeDefaultSessionAppConnections().catch(() => {});
});
