import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sma, longTermEvents, longTermRead } from './longterm.mjs';

const bars = closes => closes.map((c, i) => ({ date: `d${i}`, close: c, low: c - 1, high: c + 1 }));
const flat = (n, v) => Array(n).fill(v);

test('simple moving average', () => {
  assert.deepEqual(sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]);
});

test('close crossing the 200-day average, up and down', () => {
  const base = [...flat(150, 90), ...flat(50, 110)]; // 200-day ~95, 50-day 110: no average cross involved
  assert.deepEqual(longTermEvents(bars([...base, 94, 97])).map(e => e.type), ['LT_ABOVE_200']);
  assert.deepEqual(longTermEvents(bars([...base, 96, 94])).map(e => e.type), ['LT_BELOW_200']);
  assert.deepEqual(longTermEvents(bars(flat(202, 100))), []);
  assert.deepEqual(longTermEvents(bars(flat(150, 100))), []); // not enough history
});

test('golden cross: 50-day average crosses above the 200-day', () => {
  // long decline then a sharp rally lifts the 50-day through the 200-day
  const closes = [...Array.from({ length: 150 }, (_, i) => 200 - i * 0.5), ...Array.from({ length: 120 }, (_, i) => 125 + i * 1.2)];
  const types = closes.map((_, i) => longTermEvents(bars(closes.slice(0, i + 1))).map(e => e.type)).flat();
  assert.equal(types.filter(t => t === 'GOLDEN_CROSS').length, 1);
});

test('add zone: pullback to the 200-day while staying above it', () => {
  const base = flat(200, 100);
  const hist = [...base, 110, 101.5]; // fell into the zone (within 2% above the average) and closed above it
  assert.deepEqual(longTermEvents(bars(hist)).map(e => e.type), ['LT_ADD_ZONE']);
  assert.deepEqual(longTermEvents(bars([...base, 110, 108])), []); // still far above
});

test('plain-words long-term read', () => {
  const r = longTermRead(bars([...flat(200, 100), 90]));
  assert.equal(r.sma200, 99.95);
  assert.equal(r.pctTo200, -9.95);
  assert.match(r.read, /below the 200-day/);
});
