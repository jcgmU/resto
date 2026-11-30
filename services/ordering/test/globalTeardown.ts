import { closeDefaultAppConnections } from '../src/app';

export default async function globalTeardown(): Promise<void> {
  await closeDefaultAppConnections().catch(() => {});
}
