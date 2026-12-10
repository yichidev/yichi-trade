import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueAlerts, buildMessage } from './alert.mjs';

const base = {
  events: [], dataCheck: { ok: true, detail: 'ok' },
  snapshot: { phase: 'WAITING', price: 132.82, line: 142.94, distancePct: -7.08, support: 124.5, resistance: 164.35 },
  stoch: { k: 62.13, d: 65.89, read: 'neutral, momentum falling (K below D)' },
  lastBar: { date: '2026-12-10', low: 128.76, close: 132.82, live: true },
  name: 'NVDA', clock: { date: '2026-12-10', minutes: 660, inSession: true, close: 960 },
  news: [{ title: 'Nvidia slides - Bloomberg', url: 'https://ex.com/a' }],
  levels: { supports: [{ price: 124.5, touches: 2 }], resistances: [{ price: 141.2, touches: 3 }, { price: 164.3, touches: 1 }] },
  longTerm: { sma50: 165.2, sma200: 160.1, pctTo200: -17.04, read: 'below the 200-day, 50-day above 200-day (long-term uptrend)' },
  sources: [{ label: 'Nasdaq', url: 'n' }, { label: 'CNBC', url: 'c', check: true }, { label: 'Finviz', url: 'f' }, { label: 'TradingView', url: 't' }],
};
const held = { type: 'RETEST_HELD', key: 'RETEST_HELD:2026-12-10', grade: 'STRONG' };
const afterClose = { ...base, lastBar: { ...base.lastBar, live: false }, clock: { date: '2026-12-10', minutes: 975, inSession: false, close: 960 } };

test('monitor sends each new event once', () => {
  assert.deepEqual(dueAlerts({ summary: base, sentKeys: [], mode: 'monitor' }), []);
  const s = { ...base, events: [held] };
  assert.deepEqual(dueAlerts({ summary: s, sentKeys: [], mode: 'monitor' }), [{ key: held.key, kind: 'event', record: true }]);
  assert.deepEqual(dueAlerts({ summary: s, sentKeys: [held.key], mode: 'monitor' }), []);
  const two = { ...base, events: [held, { type: 'STOCH_BUY', key: 'STOCH_BUY:2026-12-10' }] };
  assert.deepEqual(dueAlerts({ summary: two, sentKeys: [held.key], mode: 'monitor' }).map(a => a.key), ['STOCH_BUY:2026-12-10']); // every signal gets its message
});

test('after the close, one daily message per trading day, even without a signal', () => {
  assert.deepEqual(dueAlerts({ summary: afterClose, sentKeys: [], mode: 'monitor' }), [{ key: 'DAILY:2026-12-10', kind: 'daily', record: true }]);
  assert.deepEqual(dueAlerts({ summary: afterClose, sentKeys: ['DAILY:2026-12-10'], mode: 'monitor' }), []);
  const holiday = { ...afterClose, lastBar: { ...afterClose.lastBar, date: '2026-12-09' } };
  assert.deepEqual(dueAlerts({ summary: holiday, sentKeys: [], mode: 'monitor' }), []);
  const both = dueAlerts({ summary: { ...afterClose, events: [held] }, sentKeys: [], mode: 'monitor' });
  assert.deepEqual(both.map(a => a.kind), ['event', 'daily']);
});

test('data mismatch blocks verdicts and is sent once per day', () => {
  const bad = { ...afterClose, events: [held], dataCheck: { ok: false, detail: 'diff 1%' } };
  assert.deepEqual(dueAlerts({ summary: bad, sentKeys: [], mode: 'monitor' }), [{ key: 'MISMATCH:2026-12-10', kind: 'mismatch', record: true }]);
  assert.deepEqual(dueAlerts({ summary: bad, sentKeys: ['MISMATCH:2026-12-10'], mode: 'monitor' }), []);
});

test('manual runs always send and are not recorded', () => {
  assert.deepEqual(dueAlerts({ summary: base, sentKeys: [], mode: 'status' }), [{ key: 'STATUS:2026-12-10', kind: 'status', record: false }]);
  assert.deepEqual(dueAlerts({ summary: base, sentKeys: [], mode: 'test-alert' }), [{ key: 'TEST:2026-12-10', kind: 'test', record: false }]);
});

test('messages are short and say what happened', () => {
  const ev = buildMessage({ summary: { ...base, events: [held] }, alert: { kind: 'event', key: held.key }, sentKeys: [] });
  assert.match(ev, /^\*NVDA ✅ RETEST SUCCESS\* — 💪 strongest case/);
  assert.match(ev, /<https:\/\/ex.com\/a\|Nvidia slides - Bloomberg>/);
  assert.match(ev, /not financial advice/);
  assert.match(ev, /Floors: 124.5 \(2×\) \| Ceilings: 141.2 \(3×\) · 164.3 \(1×\)/);
  assert.match(ev, /Long-term: 200-day 160.1 \(-17.04%\) · 50-day 165.2/);
  assert.ok(ev.split('\n').length <= 9);
  const second = buildMessage({ summary: { ...base, events: [held, { type: 'STOCH_BUY', key: 'STOCH_BUY:2026-12-10' }] }, alert: { kind: 'event', key: 'STOCH_BUY:2026-12-10' }, sentKeys: [] });
  assert.match(second, /^\*NVDA 🟢 STOCH RSI BUY SIGNAL\*/); // title follows the alert's own event

  const quiet = buildMessage({ summary: afterClose, alert: { kind: 'daily', key: 'DAILY:2026-12-10' }, sentKeys: ['DAILY:2026-12-09', 'APPROACHING:2026-12-09'] });
  assert.match(quiet, /DAILY CLOSE\* — no signal today/);
  const busy = buildMessage({ summary: afterClose, alert: { kind: 'daily', key: 'DAILY:2026-12-10' }, sentKeys: ['APPROACHING:2026-12-10'] });
  assert.match(busy, /signals today: 👀 APPROACHING LINE/);

  assert.match(buildMessage({ summary: base, alert: { kind: 'test', key: 'TEST:2026-12-10' }, sentKeys: [] }), /^🧪 \*TEST/);
  assert.match(buildMessage({ summary: { ...base, news: [] }, alert: { kind: 'status', key: 'STATUS:2026-12-10' }, sentKeys: [] }), /News: no headlines found/);
});

test('each symbol uses its own name and market close', () => {
  const tw = { ...base, name: 'TSMC 2330.TW', lastBar: { ...base.lastBar, live: false }, clock: { date: '2026-12-10', minutes: 13 * 60 + 40, inSession: false, close: 13 * 60 + 30 } };
  assert.deepEqual(dueAlerts({ summary: tw, sentKeys: [], mode: 'monitor' }).map(a => a.key), ['DAILY:2026-12-10']); // 13:40 Taipei
  assert.match(buildMessage({ summary: tw, alert: { kind: 'daily', key: 'DAILY:2026-12-10' }, sentKeys: [] }), /^\*TSMC 2330.TW 📊 DAILY CLOSE\*/);
});
