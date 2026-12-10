import { test } from 'node:test';
import assert from 'node:assert/strict';
import { swingPoints, clusterLevels, findLevels } from './levels.mjs';

// A wave: lows at 100 repeat (a 3-touch floor), one deeper low at 90, highs at 120 and 130.
const shape = [110, 105, 100, 105, 110, 115, 120, 115, 110, 105, 100.8, 105, 110, 115, 130, 115, 110, 100, 95, 90, 95, 100, 105, 110, 115, 110, 105, 99.5, 105, 110, 112, 111, 112, 113, 114];
const bars = shape.map((c, i) => ({ date: `d${String(i).padStart(2, '0')}`, close: c, low: c - 0.5, high: c + 0.5 }));

test('swing lows and highs need the lowest/highest value within the window on both sides', () => {
  const { lows, highs } = swingPoints(bars, 2);
  assert.deepEqual(lows.map(p => p.price), [99.5, 100.3, 89.5, 99]);
  assert.deepEqual(highs.map(p => p.price), [120.5, 130.5, 115.5, 112.5]); // a tie counts once, at its first bar
});

test('lows within 1.5% form one level; each one is a touch', () => {
  const levels = clusterLevels([{ price: 100, date: 'a' }, { price: 100.8, date: 'b' }, { price: 90, date: 'c' }, { price: 99.6, date: 'd' }], 1.5);
  assert.deepEqual(levels.map(l => [l.price, l.touches, l.last]), [[90, 1, 'c'], [100.13, 3, 'd']]);
});

test('floors below the last close, nearest first (an old top below the price counts too); ceilings above it', () => {
  const lv = findLevels(bars, { window: 2 });
  assert.deepEqual(lv.supports.map(l => [l.price, l.touches]), [[112.5, 1], [99.6, 3], [89.5, 1]]);
  assert.deepEqual(lv.resistances.map(l => [l.price, l.touches]), [[115.5, 1], [120.5, 1]]);
});

test('a broken floor turns into a ceiling', () => {
  const lv = findLevels([...bars, { date: 'd99', close: 97, low: 96, high: 101 }], { window: 2 });
  assert.equal(lv.supports[0].price, 89.5);
  assert.equal(lv.resistances[0].price, 99.6);
});
