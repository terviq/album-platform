import { defineConfig } from 'drizzle-kit';

// Generation compares schema files with the snapshots in ./migrations and needs no database.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/modules/*/schema.ts',
  out: './migrations',
});
