import { existsSync } from 'node:fs';
import { Client } from 'pg';

if (existsSync('.env')) process.loadEnvFile();
const password = process.env.ALBUM_DB_PASSWORD;
if (!password) throw new Error('Set ALBUM_DB_PASSWORD for local PostgreSQL');
const db = new Client({
  host: '127.0.0.1',
  port: Number(process.env.ALBUM_DB_PORT || 5432),
  user: 'album',
  database: 'album_dev',
  password,
  connectionTimeoutMillis: 3000,
});
try {
  await db.connect();
  await db.query('SELECT 1');
  console.log('PostgreSQL · OK');
} finally {
  await db.end();
}
