import assert from 'node:assert/strict';
import test from 'node:test';
import { HealthResponse } from './index.js';

test('health response rejects wrong status and unexpected fields', () => {
  assert.equal(HealthResponse.safeParse({ status: 'unknown' }).success, false);
  assert.equal(HealthResponse.safeParse({ status: 'ok', details: {} }).success, false);
});
