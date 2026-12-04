import { execFileSync } from 'child_process';
import path from 'path';
import { pathToFileURL } from 'url';

const scriptPath = path.resolve(__dirname, '../../scripts/migrate-table-status.mjs');
const scriptUrl = pathToFileURL(scriptPath).href;

function runInNodeEsm<T = any>(body: string): T {
  const harness = `
    import * as mod from ${JSON.stringify(scriptUrl)};
    class FakeRedis {
      constructor() {
        this.store = new Map();
        this.setCalls = [];
      }
      seedString(key, obj) {
        this.store.set(key, { type: 'string', value: JSON.stringify(obj) });
      }
      seedSet(key, members) {
        this.store.set(key, { type: 'set', value: new Set(members) });
      }
      async scan(cursor, _matchKw, pattern) {
        if (cursor !== '0') return ['0', []];
        const regex = new RegExp('^' + pattern.replace(/[.+?^\${}()|[\\]\\\\]/g, '\\\\$&').replace(/\\*/g, '.*') + '$');
        const matchingKeys = Array.from(this.store.keys()).filter((k) => regex.test(k));
        return ['0', matchingKeys];
      }
      async type(key) {
        return this.store.get(key)?.type ?? 'none';
      }
      async get(key) {
        const entry = this.store.get(key);
        if (!entry) return null;
        if (entry.type !== 'string') {
          throw new Error('WRONGTYPE Operation against a key holding the wrong kind of value');
        }
        return entry.value;
      }
      async set(key, value) {
        this.setCalls.push({ key, value });
        this.store.set(key, { type: 'string', value });
        return 'OK';
      }
    }
    const run = async () => {
      ${body}
    };
    const out = await run();
    process.stdout.write(JSON.stringify(out));
  `;

  const stdout = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', harness],
    { encoding: 'utf8' }
  );
  return JSON.parse(stdout);
}

describe('migrate-table-status.mjs unit tests', () => {
  it('maps AVAILABLE/OCCUPIED/RESERVED -> active, DISABLED -> inactive, and ignores active/inactive/deleted', () => {
    const res = runInNodeEsm(`
      return {
        available: mod.mapLegacyTableStatus('AVAILABLE'),
        occupied: mod.mapLegacyTableStatus('OCCUPIED'),
        reserved: mod.mapLegacyTableStatus('RESERVED'),
        disabled: mod.mapLegacyTableStatus('DISABLED'),
        active: mod.mapLegacyTableStatus('active'),
        inactive: mod.mapLegacyTableStatus('inactive'),
        deleted: mod.mapLegacyTableStatus('deleted'),
        cliDryRun: mod.parseCliArgs(['node', 'script.mjs', '--dry-run']),
        cliDefault: mod.parseCliArgs(['node', 'script.mjs']),
      };
    `);

    expect(res.available).toBe('active');
    expect(res.occupied).toBe('active');
    expect(res.reserved).toBe('active');
    expect(res.disabled).toBe('inactive');
    expect(res.active).toBeNull();
    expect(res.inactive).toBeNull();
    expect(res.deleted).toBeNull();
    expect(res.cliDryRun).toEqual({ dryRun: true });
    expect(res.cliDefault).toEqual({ dryRun: false });
  });

  it('migrates legacy tables in Redis while preserving fields, skipping reservation sets, and remaining idempotent', () => {
    const res = runInNodeEsm(`
      const redis = new FakeRedis();
      redis.seedString('table:t1:tb-1', {
        tableId: 'tb-1',
        tenantId: 't1',
        label: 'Mesa 1',
        zoneId: 'z1',
        capacity: 4,
        status: 'AVAILABLE',
        qrKey: 'qr-1',
      });
      redis.seedString('table:t1:tb-2', {
        tableId: 'tb-2',
        tenantId: 't1',
        label: 'Mesa 2',
        status: 'OCCUPIED',
        qrKey: 'qr-2',
      });
      redis.seedString('table:t1:tb-3', {
        tableId: 'tb-3',
        tenantId: 't1',
        label: 'Mesa 3',
        status: 'RESERVED',
        qrKey: 'qr-3',
      });
      redis.seedString('table:t1:tb-4', {
        tableId: 'tb-4',
        tenantId: 't1',
        label: 'Mesa 4',
        status: 'DISABLED',
        qrKey: 'qr-4',
      });
      redis.seedString('table:t1:tb-5', {
        tableId: 'tb-5',
        tenantId: 't1',
        label: 'Mesa 5',
        status: 'active',
        qrKey: 'qr-5',
      });
      redis.seedString('table:t1:tb-6', {
        tableId: 'tb-6',
        tenantId: 't1',
        label: 'Mesa 6',
        status: 'inactive',
        qrKey: 'qr-6',
      });
      redis.seedString('table:t1:tb-7', {
        tableId: 'tb-7',
        tenantId: 't1',
        label: 'Mesa 7',
        status: 'deleted',
        qrKey: 'qr-7',
      });
      redis.seedSet('table:tb-1:reservations', ['res-1']);

      const firstRun = await mod.migrateTableStatuses(redis, { dryRun: false });
      const firstSetCount = redis.setCalls.length;
      const tb1 = JSON.parse(await redis.get('table:t1:tb-1'));
      const tb2 = JSON.parse(await redis.get('table:t1:tb-2'));
      const tb3 = JSON.parse(await redis.get('table:t1:tb-3'));
      const tb4 = JSON.parse(await redis.get('table:t1:tb-4'));
      const tb5 = JSON.parse(await redis.get('table:t1:tb-5'));
      const tb6 = JSON.parse(await redis.get('table:t1:tb-6'));
      const tb7 = JSON.parse(await redis.get('table:t1:tb-7'));

      redis.setCalls = [];
      const secondRun = await mod.migrateTableStatuses(redis, { dryRun: false });
      const secondSetCount = redis.setCalls.length;

      return { firstRun, firstSetCount, secondRun, secondSetCount, tb1, tb2, tb3, tb4, tb5, tb6, tb7 };
    `);

    expect(res.firstRun.migrated).toBe(4);
    expect(res.firstRun.unchanged).toBe(3);
    expect(res.firstRun.skippedNonTable).toBe(1);
    expect(res.firstSetCount).toBe(4);

    expect(res.tb1).toMatchObject({
      tableId: 'tb-1',
      zoneId: 'z1',
      capacity: 4,
      status: 'active',
      qrKey: 'qr-1',
    });
    expect(res.tb2.status).toBe('active');
    expect(res.tb3.status).toBe('active');
    expect(res.tb4.status).toBe('inactive');
    expect(res.tb5.status).toBe('active');
    expect(res.tb6.status).toBe('inactive');
    expect(res.tb7.status).toBe('deleted');

    expect(res.secondRun.migrated).toBe(0);
    expect(res.secondRun.unchanged).toBe(7);
    expect(res.secondSetCount).toBe(0);
  });

  it('supports --dry-run without writing any changes to Redis', () => {
    const res = runInNodeEsm(`
      const redis = new FakeRedis();
      redis.seedString('table:t1:tb-1', {
        tableId: 'tb-1',
        tenantId: 't1',
        label: 'Mesa 1',
        status: 'AVAILABLE',
        qrKey: 'qr-1',
      });
      redis.seedString('table:t1:tb-2', {
        tableId: 'tb-2',
        tenantId: 't1',
        label: 'Mesa 2',
        status: 'DISABLED',
        qrKey: 'qr-2',
      });

      const dryRes = await mod.migrateTableStatuses(redis, { dryRun: true });
      const setCount = redis.setCalls.length;
      const tb1 = JSON.parse(await redis.get('table:t1:tb-1'));
      const tb2 = JSON.parse(await redis.get('table:t1:tb-2'));
      return { dryRes, setCount, tb1, tb2 };
    `);

    expect(res.dryRes.dryRun).toBe(true);
    expect(res.dryRes.migrated).toBe(2);
    expect(res.setCount).toBe(0);
    expect(res.tb1.status).toBe('AVAILABLE');
    expect(res.tb2.status).toBe('DISABLED');
  });
});
