import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionOpenUnix, parseNasdaqHistory, crossCheck, todayBarFromCnbc, nyNow, parseNewsRss } from './fetch.mjs';

test('session open is 09:30 New York in winter (UTC-5) and summer (UTC-4)', () => {
  assert.equal(sessionOpenUnix('2026-12-09'), Date.UTC(2026, 11, 9, 14, 30) / 1000);
  assert.equal(sessionOpenUnix('2026-07-15'), Date.UTC(2026, 6, 15, 13, 30) / 1000);
});

test('Nasdaq rows parse to sorted bars stamped like TradingView', () => {
  const bars = parseNasdaqHistory([
    { date: '12/09/2026', open: '$129.96', high: '$134.39', low: '$128.76', close: '$132.82' },
    { date: '12/08/2026', open: '$130.77', high: '$132.93', low: '$128.75', close: '$129.86' },
  ]);
  assert.deepEqual(bars.map(b => b.date), ['2026-12-08', '2026-12-09']);
  assert.equal(bars[1].time, 1796826600); // TradingView's bar time for Dec 9
  assert.equal(bars[1].close, 132.82);
});

test('cross-check flags a >0.3% disagreement between Nasdaq and CNBC', () => {
  const bars = [{ date: '2026-12-09', close: 132.82 }];
  assert.equal(crossCheck(bars, 132.82, '2026-12-10').ok, true);
  assert.equal(crossCheck(bars, 134.0, '2026-12-10').ok, false);
  assert.equal(crossCheck([], 132.82, '2026-12-10').ok, false);
});

test('today bar comes from CNBC regular-session fields only after the open, and only if Nasdaq lacks it', () => {
  const hist = [{ date: '2026-12-09' }];
  const q = { last: '140', open: '133', high: '141', low: '132.5', last_time: '2026-12-10T11:00:00.000-0500' };
  const midday = { date: '2026-12-10', minutes: 660, inSession: true };
  assert.deepEqual(todayBarFromCnbc(q, hist, midday), { date: '2026-12-10', time: sessionOpenUnix('2026-12-10'), open: 133, high: 141, low: 132.5, close: 140, live: true });
  assert.equal(todayBarFromCnbc(q, hist, { ...midday, minutes: 500, inSession: false }), null); // pre-market
  assert.equal(todayBarFromCnbc(q, [{ date: '2026-12-10' }], midday), null);                 // Nasdaq has it
  assert.equal(todayBarFromCnbc({ ...q, high: '0.00' }, hist, midday), null);                 // no trades yet
  assert.equal(todayBarFromCnbc(q, hist, { ...midday, minutes: 980, inSession: false }).live, false); // after close
});

test('nyNow knows the regular session', () => {
  assert.equal(nyNow(Date.UTC(2026, 11, 10, 16, 0) / 1000).inSession, true);  // Thu 11:00 ET
  assert.equal(nyNow(Date.UTC(2026, 11, 12, 16, 0) / 1000).inSession, false); // Saturday
});

test('news RSS gives the newest headlines with links', () => {
  const xml = `<rss><channel><title>feed</title>
    <item><title>Nvidia slides after OpenAI fears &amp; slow 10-Q - Bloomberg</title><link>https://ex.com/a</link><pubDate>Thu, 10 Dec 2026 12:00:00 GMT</pubDate></item>
    <item><title><![CDATA[Older story - Reuters]]></title><link>https://ex.com/b</link><pubDate>Wed, 09 Dec 2026 12:00:00 GMT</pubDate></item>
    <item><title>Third - CNBC</title><link>https://ex.com/c</link><pubDate>Thu, 10 Dec 2026 15:00:00 GMT</pubDate></item>
  </channel></rss>`;
  assert.deepEqual(parseNewsRss(xml, 2), [
    { title: 'Third - CNBC', url: 'https://ex.com/c' },
    { title: 'Nvidia slides after OpenAI fears & slow 10-Q - Bloomberg', url: 'https://ex.com/a' },
  ]);
  assert.deepEqual(parseNewsRss('<rss></rss>'), []);
});
