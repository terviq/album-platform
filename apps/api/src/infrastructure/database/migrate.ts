import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';
import { localDatabase } from './config.js';

// Applies committed migrations newer than the last one recorded in this database. A file older
// than that record is skipped even if it never ran here, so reset the local volume after a rebase.
const migrationsFolder = fileURLToPath(new URL('../../../migrations', import.meta.url));
const db = new Client(localDatabase());
try {
  await db.connect();
  await migrate(drizzle(db), { migrationsFolder });
  const applied = await db.query('SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations');
  console.log(`PostgreSQL · 마이그레이션 ${applied.rows[0].count}건 적용 상태`);
} finally {
  await db.end();
}
