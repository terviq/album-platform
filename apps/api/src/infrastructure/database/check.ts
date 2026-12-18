import { Client } from 'pg';
import { localDatabase } from './config.js';

const db = new Client(localDatabase());
try {
  await db.connect();
  await db.query('SELECT 1');
  console.log('PostgreSQL · OK');
} finally {
  await db.end();
}
