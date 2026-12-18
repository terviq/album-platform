import assert from 'node:assert/strict';
import test from 'node:test';
import { effectiveDpi, millimetersToPixels } from './index.js';

test('preserves fractional coordinates and negative offsets', () => {
  assert.equal(millimetersToPixels(-25.4, 300), -300);
  assert.equal(millimetersToPixels(0, 300), 0);
  assert.ok(Math.abs(millimetersToPixels(3, 300) - 35.43307) < 0.00001);
  assert.equal(effectiveDpi(600, 50.8), 300);
});

test('rejects invalid physical lengths and resolutions', () => {
  for (const invalid of [0, -1, NaN, Infinity]) {
    assert.throws(() => effectiveDpi(300, invalid), RangeError);
    assert.throws(() => millimetersToPixels(20, invalid), RangeError);
  }
});
