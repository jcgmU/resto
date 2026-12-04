#!/usr/bin/env node

import { createRequire } from 'module';
import { pathToFileURL } from 'url';

export function mapLegacyTableStatus(status) {
  if (status === 'AVAILABLE' || status === 'OCCUPIED' || status === 'RESERVED') {
    return 'active';
  }
  if (status === 'DISABLED') {
    return 'inactive';
  }
  return null;
}

export async function migrateTableStatuses(redis, { dryRun = false } = {}) {
  let cursor = '0';
  let scanned = 0;
  let migrated = 0;
  let unchanged = 0;
  let skippedNonTable = 0;
  const details = [];

  do {
    const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', 'table:*:*', 'COUNT', 200);
    cursor = nextCursor;

    for (const key of keys) {
      scanned++;
      const keyType = await redis.type(key);
      if (keyType !== 'string') {
        skippedNonTable++;
        continue;
      }

      const raw = await redis.get(key);
      if (!raw) {
        skippedNonTable++;
        continue;
      }

      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        skippedNonTable++;
        continue;
      }

      if (!parsed || typeof parsed !== 'object' || typeof parsed.tableId !== 'string' || typeof parsed.status !== 'string') {
        skippedNonTable++;
        continue;
      }

      const nextStatus = mapLegacyTableStatus(parsed.status);
      if (!nextStatus) {
        unchanged++;
        continue;
      }

      const updated = {
        ...parsed,
        status: nextStatus,
      };

      if (!dryRun) {
        await redis.set(key, JSON.stringify(updated));
      }

      migrated++;
      details.push({
        key,
        tableId: parsed.tableId,
        from: parsed.status,
        to: nextStatus,
      });
    }
  } while (cursor !== '0');

  return {
    dryRun,
    scanned,
    migrated,
    unchanged,
    skippedNonTable,
    details,
  };
}

function loadRedisConstructor() {
  const require = createRequire(import.meta.url);
  try {
    return require('ioredis');
  } catch {
    const sessionRequire = createRequire(new URL('../package.json', import.meta.url));
    return sessionRequire('ioredis');
  }
}

export function parseCliArgs(argv = process.argv) {
  return {
    dryRun: argv.includes('--dry-run'),
  };
}

async function main() {
  const { dryRun } = parseCliArgs(process.argv);
  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
  const Redis = loadRedisConstructor();
  const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
  });

  try {
    const pong = await redis.ping();
    if (pong !== 'PONG') {
      throw new Error(`Unexpected PING response: ${pong}`);
    }

    const summary = await migrateTableStatuses(redis, { dryRun });
    console.log(
      JSON.stringify(
        {
          script: 'migrate-table-status',
          redisUrl,
          ...summary,
        },
        null,
        2
      )
    );
  } finally {
    await redis.quit().catch(() => {});
  }
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  main().catch((err) => {
    console.error('[migrate-table-status] Error:', err?.message || err);
    process.exit(1);
  });
}
