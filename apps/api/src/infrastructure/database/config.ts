import { existsSync } from 'node:fs';
import type { ClientConfig } from 'pg';

export function localDatabase(): ClientConfig {
  if (existsSync('.env')) process.loadEnvFile();
  const password = process.env.ALBUM_DB_PASSWORD;
  if (!password) throw new Error('Set ALBUM_DB_PASSWORD for local PostgreSQL');
  return {
    host: '127.0.0.1',
    port: Number(process.env.ALBUM_DB_PORT || 5432),
    user: 'album',
    database: 'album_dev',
    password,
    connectionTimeoutMillis: 3000,
  };
}
