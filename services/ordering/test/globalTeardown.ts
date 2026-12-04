export default async function globalTeardown(): Promise<void> {
  require('./jest.env');
  const { closeDefaultAppConnections } = require('../src/app');
  await closeDefaultAppConnections().catch(() => {});
}
