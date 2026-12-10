import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueAlerts, buildMessage } from './alert.mjs';

const base = {
  events: [], dataCheck: { ok: true, detail: 'ok' },
  snapshot: { phase: 'WAITING', price: 132.82, line: 142.94, distancePct: -7.08, support: 124.5, resistance: 164.35 },
  stoch: { k: 62.13, d: 65.89, read: 'neutral, momentum falling (K below D)' },
  lastBar: { date: '2026-12-10', low: 128.76, close: 132.82, live: true },
  nyTime: { date: '2026-12-10', minutes: 660, inSession: true },
  news: [{ title: 'Nvidia slides - Bloomberg', url: 'https://ex.com/a' }],
  sources: { nasdaqHistory: 'n', cnbc: 'c', finviz: 'f', tradingview: 't' },
};
const held = { type: 'RETEST_HELD', key: 'RETEST_HELD:2026-12-10', grade: 'STRONG' };
const afterClose = { ...base, lastBar: { ...base.lastBar, live: false }, nyTime: { date: '2026-12-10', minutes: 975, inSession: false } };

test('monitor sends each new event once', () => {
  assert.deepEqual(dueAlerts({ summary: base, sentKeys: [], mode: 'monitor' }), []);
  const s = { ...base, events: [held] };
  assert.deepEqual(dueAlerts({ summary: s, sentKeys: [], mode: 'monitor' }), [{ key: held.key, kind: 'event', record: true }]);
  assert.deepEqual(dueAlerts({ summary: s, sentKeys: [held.key], mode: 'monitor' }), []);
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
  assert.ok(ev.split('\n').length <= 7);

  const quiet = buildMessage({ summary: afterClose, alert: { kind: 'daily', key: 'DAILY:2026-12-10' }, sentKeys: ['DAILY:2026-12-09', 'APPROACHING:2026-12-09'] });
  assert.match(quiet, /DAILY CLOSE\* — no signal today/);
  const busy = buildMessage({ summary: afterClose, alert: { kind: 'daily', key: 'DAILY:2026-12-10' }, sentKeys: ['APPROACHING:2026-12-10'] });
  assert.match(busy, /signals today: 👀 APPROACHING LINE/);

  assert.match(buildMessage({ summary: base, alert: { kind: 'test', key: 'TEST:2026-12-10' }, sentKeys: [] }), /^🧪 \*TEST/);
  assert.match(buildMessage({ summary: { ...base, news: [] }, alert: { kind: 'status', key: 'STATUS:2026-12-10' }, sentKeys: [] }), /News: no headlines found/);
});
