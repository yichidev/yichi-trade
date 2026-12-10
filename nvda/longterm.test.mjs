import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sma, longTermRead } from './longterm.mjs';

const bars = closes => closes.map((c, i) => ({ date: `d${i}`, close: c, low: c - 1, high: c + 1 }));
const flat = (n, v) => Array(n).fill(v);

test('simple moving average', () => {
  assert.deepEqual(sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]);
});

test('plain-words long-term read', () => {
  const r = longTermRead(bars([...flat(200, 100), 90]));
  assert.equal(r.sma200, 99.95);
  assert.equal(r.pctTo200, -9.95);
  assert.match(r.read, /below the 200-day/);
});
