import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionOpenUnix, parseNasdaqHistory, crossCheck, todayBarFromCnbc, nyNow, parseNewsRss, parseTwseMonth, twseMonths, todayBarFromMis, sourceUrls } from './fetch.mjs';
import { marketNow, sessionOpenUnix as openAt } from './markets.mjs';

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

test('Taiwan clock: session 09:00-13:30 Taipei, bars stamped at the open', () => {
  assert.equal(openAt('tw', '2026-12-10'), Date.UTC(2026, 11, 10, 1, 0) / 1000);
  assert.equal(marketNow('tw', Date.UTC(2026, 11, 10, 3, 0) / 1000).inSession, true);   // 11:00 Taipei
  assert.equal(marketNow('tw', Date.UTC(2026, 11, 10, 6, 0) / 1000).inSession, false);  // 14:00, closed
});

test('TWSE monthly table: numbers with commas, days without trades skipped', () => {
  const json = { stat: 'OK', data: [
    ['2026/12/09', '30,000,000', '1', '2,120.00', '2,135.00', '2,100.00', '2,115.00', '-5.00', '1', ''],
    ['2026/12/10', '28,217,385', '1', '2,160.00', '2,160.00', '2,110.00', '2,110.00', 'X0.00', '1', ''],
    ['2026/12/11', '0', '0', '--', '--', '--', '--', ' 0.00', '0', ''],
  ] };
  assert.deepEqual(parseTwseMonth(json).map(b => [b.date, b.open, b.high, b.low, b.close]),
    [['2026-12-09', 2120, 2135, 2100, 2115], ['2026-12-10', 2160, 2160, 2110, 2110]]);
  assert.deepEqual(parseTwseMonth({ stat: 'Sorry, no data' }), []);
});

test('TWSE history: 15 months on a cold start, then only from the cached month on', () => {
  const cold = twseMonths([], '2026-12-10');
  assert.equal(cold.length, 15);
  assert.deepEqual([cold[0], cold.at(-1)], ['20251001', '20261201']);
  assert.deepEqual(twseMonths([{ date: '2026-11-28' }], '2026-12-10'), ['20261101', '20261201']);
});

test('Taiwan live bar from the MIS board, falling back to CNBC between trades', () => {
  const clock = marketNow('tw', Date.UTC(2026, 11, 10, 3, 0) / 1000);
  const mis = { z: '2110.0000', o: '2160.0000', h: '2160.0000', l: '2105.0000', d: '20261210' };
  const hist = [{ date: '2026-12-09' }];
  assert.deepEqual(todayBarFromMis(mis, 2111, hist, clock), { date: '2026-12-10', time: openAt('tw', '2026-12-10'), open: 2160, high: 2160, low: 2105, close: 2110, live: true });
  assert.equal(todayBarFromMis({ ...mis, z: '-' }, 2111, hist, clock).close, 2111);
  assert.equal(todayBarFromMis(mis, 2111, [{ date: '2026-12-10' }], clock), null);      // TWSE already has it
  assert.equal(todayBarFromMis({ ...mis, d: '20261209' }, 2111, hist, clock), null);    // board still shows yesterday
});

test('source links follow the feed: ETF page for SPY, TWSE for Taiwan', () => {
  assert.match(sourceUrls({ feed: 'nasdaq', assetclass: 'etf', symbol: 'SPY', tradingview: 'AMEX:SPY' })[0].url, /market-activity\/etf\/spy/);
  assert.deepEqual(sourceUrls({ feed: 'twse', symbol: '2330', cnbc: '2330-TW', tradingview: 'TWSE:2330' }).map(s => s.label), ['TWSE', 'CNBC', 'TradingView']);
});
