import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, lineAt, initialState, replay } from './evaluate.mjs';

// Flat line at 100 keeps the arithmetic obvious.
const config = {
  line: { p1: { time: 0, price: 100 }, p2: { time: 1e10, price: 100 } },
  support: 80, resistance: 130,
  approachPct: 3, resetApproachPct: 5, breakoutPct: 1, retestTouchPct: 1, failPct: 1, retestWindowDays: 15,
};
const DAY = 86400;
const OPEN = Date.UTC(2026, 11, 7, 14, 30) / 1000; // Mon 2026-12-07 09:30 ET
const bar = (day, o) => ({ time: OPEN + day * DAY, open: 95, high: 96, low: 94, close: 95, ...o });
const afterClose = day => OPEN + day * DAY + 7 * 3600; // 16:30 ET
const midSession = day => OPEN + day * DAY + 2 * 3600; // 11:30 ET
const types = r => r.events.map(e => e.type);

test('lineAt interpolates the user line', () => {
  const line = { p1: { time: 0, price: 200 }, p2: { time: 10, price: 100 } };
  assert.equal(lineAt(line, 5), 150);
});

test('close above line +1% is a breakout; a wick alone is not', () => {
  const wick = evaluate({ config, state: initialState(), bars: [bar(0, { high: 105, close: 99 })], now: afterClose(0) });
  assert.deepEqual(types(wick), []);
  const brk = evaluate({ config, state: initialState(), bars: [bar(0, { high: 104, close: 102 })], now: afterClose(0) });
  assert.deepEqual(types(brk), ['BREAKOUT']);
  assert.equal(brk.state.phase, 'BROKEN_OUT');
});

test('pullback that touches the line and closes above it = retest held', () => {
  let r = evaluate({ config, state: initialState(), bars: [bar(0, { close: 102, high: 103 })], now: afterClose(0) });
  r = evaluate({ config, state: r.state, bars: [bar(0, { close: 102 }), bar(1, { low: 100.5, close: 101.5, high: 103 })], now: afterClose(1) });
  assert.deepEqual(types(r), ['RETEST_HELD']);
  assert.equal(r.state.phase, 'HELD');
});

test('closing back below line -1% after breakout = retest failed', () => {
  let r = evaluate({ config, state: initialState(), bars: [bar(0, { close: 102, high: 103 })], now: afterClose(0) });
  r = evaluate({ config, state: r.state, bars: [bar(1, { low: 97, close: 98.5 })], now: afterClose(1) });
  assert.deepEqual(types(r), ['RETEST_FAILED']);
  assert.equal(r.state.phase, 'WAITING');
});

test('close just under the line waits for the next close to decide', () => {
  let r = evaluate({ config, state: initialState(), bars: [bar(0, { close: 102, high: 103 })], now: afterClose(0) });
  r = evaluate({ config, state: r.state, bars: [bar(1, { low: 99.2, close: 99.5 })], now: afterClose(1) });
  assert.deepEqual(types(r), []);
  assert.equal(r.state.phase, 'RETESTING');
  r = evaluate({ config, state: r.state, bars: [bar(2, { low: 99.5, close: 100.4 })], now: afterClose(2) });
  assert.deepEqual(types(r), ['RETEST_HELD']);
});

test('no retest within the window expires', () => {
  let r = evaluate({ config, state: initialState(), bars: [bar(0, { close: 102, high: 103 })], now: afterClose(0) });
  r = evaluate({ config, state: r.state, bars: [bar(16, { low: 110, close: 112, high: 113 })], now: afterClose(16) });
  assert.deepEqual(types(r), ['NO_RETEST']);
});

test('missed runs are caught up in order and each bar is processed once', () => {
  const bars = [bar(0, { close: 102, high: 103 }), bar(1, { low: 100.2, close: 101, high: 102 })];
  const r = evaluate({ config, state: initialState(), bars, now: afterClose(1) });
  assert.deepEqual(types(r), ['BREAKOUT', 'RETEST_HELD']);
  const again = evaluate({ config, state: r.state, bars, now: afterClose(1) + 1800 });
  assert.deepEqual(types(again), []);
});

test('intraday: approaching heads-up fires once, re-arms after moving away', () => {
  let r = evaluate({ config, state: initialState(), bars: [bar(0, { close: 98 })], now: midSession(0) });
  assert.deepEqual(types(r), ['APPROACHING']);
  r = evaluate({ config, state: r.state, bars: [bar(0, { close: 98.5 })], now: midSession(0) + 1800 });
  assert.deepEqual(types(r), []);
  r = evaluate({ config, state: r.state, bars: [bar(0, { close: 94 })], now: midSession(0) + 3600 });
  r = evaluate({ config, state: r.state, bars: [bar(0, { close: 97.5 })], now: midSession(0) + 5400 });
  assert.deepEqual(types(r), ['APPROACHING']);
});

test('intraday after a breakout: dip to the line and back above = buy point now, once per day; no verdict before the close', () => {
  let r = evaluate({ config, state: initialState(), bars: [bar(0, { close: 102, high: 103 })], now: afterClose(0) });
  const brokeOut = r.state;
  r = evaluate({ config, state: brokeOut, bars: [bar(0, { close: 102 }), bar(1, { low: 100.3, close: 99.6 })], now: midSession(1) });
  assert.deepEqual(types(r), ['RETEST_TOUCH']); // touching, still just under the line
  r = evaluate({ config, state: r.state, bars: [bar(0, { close: 102 }), bar(1, { low: 100.3, close: 100.8 })], now: midSession(1) + 900 });
  assert.deepEqual(types(r), ['BUY_POINT']);   // back above the line: the retest is holding now
  assert.equal(r.state.phase, 'BROKEN_OUT');
  r = evaluate({ config, state: r.state, bars: [bar(0, { close: 102 }), bar(1, { low: 100.1, close: 100.6 })], now: midSession(1) + 1800 });
  assert.deepEqual(types(r), []);
});

test('intraday: breaking out now, and retest failing now', () => {
  const brk = evaluate({ config, state: initialState(), bars: [bar(0, { high: 102, close: 101.6 })], now: midSession(0) });
  assert.deepEqual(types(brk), ['BREAKOUT_LIVE']);
  assert.equal(brk.state.phase, 'WAITING'); // the close confirms it
  const r = evaluate({ config, state: initialState(), bars: [bar(0, { close: 102, high: 103 })], now: afterClose(0) });
  const fail = evaluate({ config, state: r.state, bars: [bar(0, { close: 102 }), bar(1, { low: 98, close: 98.5 })], now: midSession(1) });
  assert.deepEqual(types(fail), ['RETEST_FAILING']);
});

test('support break is reported once', () => {
  let r = evaluate({ config, state: initialState(), bars: [bar(0, { low: 78, close: 79 })], now: afterClose(0) });
  assert.deepEqual(types(r), ['SUPPORT_BROKEN']);
  r = evaluate({ config, state: r.state, bars: [bar(0, { low: 78, close: 79 }), bar(1, { low: 77, close: 78 })], now: afterClose(1) });
  assert.deepEqual(types(r), []);
});

test('rejects empty bars', () => {
  assert.throws(() => evaluate({ config, state: initialState(), bars: [], now: 0 }), /no bars/);
});

test('replay: stateless, only the newest bar is news, highest priority first, keyed for dedupe', () => {
  const bars = [bar(0, { close: 102, high: 103 }), bar(1, { low: 100.2, close: 101, high: 102 })];
  const day0 = replay({ config, bars: bars.slice(0, 1), now: afterClose(0) });
  assert.deepEqual(day0.events.map(e => e.key), ['BREAKOUT:2026-12-07']);
  const day1 = replay({ config, bars, now: afterClose(1) });
  assert.deepEqual(day1.events.map(e => e.key), ['RETEST_HELD:2026-12-08']); // breakout of day 0 is old news
  const sameAgain = replay({ config, bars, now: afterClose(1) + 3600 });
  assert.deepEqual(sameAgain.events.map(e => e.key), ['RETEST_HELD:2026-12-08']); // same key -> caller skips
});

test('replay ignores bars before the line starts', () => {
  const lateLine = { ...config, line: { p1: { time: OPEN + 1 * DAY, price: 100 }, p2: { time: 1e10, price: 100 } } };
  const r = replay({ config: lateLine, bars: [bar(0, { close: 120, high: 121 }), bar(1, { close: 95 })], now: afterClose(1) });
  assert.deepEqual(r.events, []);
});
