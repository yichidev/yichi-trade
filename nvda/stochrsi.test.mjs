import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stochRsi, stochSignal, stochRead, buyGrade } from './stochrsi.mjs';

const fx = JSON.parse(readFileSync(new URL('./fixtures/nvda_closes_to_2026-12-09.json', import.meta.url)));

test('matches TradingView Stoch RSI (3,3,14,14) on NVDA Dec 9 2026', () => {
  const { k, d } = stochRsi(fx.closes);
  assert.equal(k.at(-1).toFixed(2), fx.tradingview.k.toFixed(2));
  assert.equal(d.at(-1).toFixed(2), fx.tradingview.d.toFixed(2));
});

test('buy = K crosses above D from oversold; sell = K crosses below D from overbought', () => {
  assert.equal(stochSignal([10, 25], [15, 18]), 'STOCH_BUY');
  assert.equal(stochSignal([90, 70], [85, 82]), 'STOCH_SELL');
  assert.equal(stochSignal([40, 55], [45, 50]), null); // cross in the middle zone is ignored
  assert.equal(stochSignal([null, 10], [5, 8]), null);
});

test('plain-words read', () => {
  assert.equal(stochRead([50, 85], [50, 80]), 'overbought, momentum rising (K above D)');
  assert.equal(stochRead([50, 62.13], [50, 65.89]), 'neutral, momentum falling (K below D)');
});

test('buy grade: retest held + momentum rising is strongest; Stoch buy under the line is a bounce only', () => {
  assert.equal(buyGrade('RETEST_HELD', 'HELD', 55, 50), 'STRONG');
  assert.equal(buyGrade('RETEST_HELD', 'HELD', 70, 85), 'WEAKER');
  assert.equal(buyGrade('BUY_POINT', 'BROKEN_OUT', 55, 50), 'STRONG'); // live buy point is graded the same way
  assert.equal(buyGrade('STOCH_BUY', 'WAITING', 25, 18), 'BOUNCE_ONLY');
  assert.equal(buyGrade('STOCH_BUY', 'BROKEN_OUT', 25, 18), 'SUPPORTING');
  assert.equal(buyGrade('APPROACHING', 'WAITING', 25, 18), null);
});
