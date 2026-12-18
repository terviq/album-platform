import assert from 'node:assert/strict';
import test from 'node:test';
import { placementDpi } from './index.js';

test('uses the limiting axis of the crop', () => {
  const printed = { width: 50.8, height: 25.4 };
  assert.equal(placementDpi({ width: 600, height: 200 }, printed), 200);
  assert.equal(placementDpi({ width: 300, height: 400 }, printed), 150);
});
