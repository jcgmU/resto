import fs from 'fs';
import path from 'path';
import { PrismaOrderRepository } from '../../src/infrastructure/persistence/PrismaOrderRepository';

describe('S9 TDD — cart_reservation_fences Prisma migration & no runtime DDL', () => {
  const prismaDir = path.resolve(__dirname, '../../prisma');
  const migrationsDir = path.join(prismaDir, 'migrations');
  const schemaPath = path.join(prismaDir, 'schema.prisma');

  test('1. Existe una migración Prisma posterior a 20261130 que crea la tabla cart_reservation_fences', () => {
    const entries = fs.readdirSync(migrationsDir, { withFileTypes: true });
    const migrationFolders = entries
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .filter((name) => /^20261130\d+/.test(name) || name > '20261130999999');

    expect(migrationFolders.length).toBeGreaterThan(0);

    const fenceSqlFound = migrationFolders.some((folder) => {
      const sqlPath = path.join(migrationsDir, folder, 'migration.sql');
      if (!fs.existsSync(sqlPath)) return false;
      const sql = fs.readFileSync(sqlPath, 'utf-8');
      return (
        sql.includes('cart_reservation_fences') &&
        sql.includes('operation_id') &&
        sql.includes('tenant_id') &&
        sql.includes('session_id') &&
        sql.includes('order_id') &&
        sql.includes('status') &&
        sql.includes('updated_at')
      );
    });

    expect(fenceSqlFound).toBe(true);
  });

  test('2. schema.prisma declara el modelo CartReservationFence mapeado a cart_reservation_fences', () => {
    const schema = fs.readFileSync(schemaPath, 'utf-8');
    expect(schema).toMatch(/model\s+CartReservationFence\s*\{[\s\S]*?@@map\("cart_reservation_fences"\)[\s\S]*?\}/);
  });

  test('3. PrismaOrderRepository no ejecuta DDL runtime (CREATE TABLE) en claimReservationFence ni abortReservationFence', async () => {
    const executedSql: string[] = [];
    const mockPrisma: any = {
      order: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $executeRawUnsafe: jest.fn(async (sql: string) => {
        executedSql.push(sql);
        return 1;
      }),
      $queryRawUnsafe: jest.fn(async (sql: string) => {
        executedSql.push(sql);
        return [{ status: 'COMMITTED' }];
      }),
    };

    const repo = new PrismaOrderRepository(mockPrisma);
    expect((repo as any).ensureFenceTable).toBeUndefined();

    await repo.claimReservationFence('t-1', 's-1', 'op-1', 'ord-1', mockPrisma);
    await repo.abortReservationFence('t-1', 's-1', 'op-2', 'ord-2', mockPrisma);

    const hasCreateTableDdl = executedSql.some((s) => /CREATE\s+TABLE/i.test(s));
    expect(hasCreateTableDdl).toBe(false);
  });
});
