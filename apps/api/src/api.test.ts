import assert from 'node:assert/strict';
import test from 'node:test';
import { HealthResponse } from '@album/contracts';
import { createApi } from './bootstrap.js';

test('serves only a minimal health response at the expected prefix', async (t) => {
  const app = await createApi();
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();
  const response = await fetch(`${url}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(HealthResponse.parse(await response.json()), { status: 'ok' });
  assert.equal((await fetch(`${url}/health`)).status, 404);
  assert.equal((await fetch(`${url}/api/health`, { method: 'POST' })).status, 404);
});
