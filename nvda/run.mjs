// One monitor run for one symbol: fetch prices -> apply the rules -> decide what is due. Only when a message is due
// does it fetch the extras (news, Finviz picture) and write the messages; the workflow then draws the chart from run.json.
// Most 15-minute runs send nothing, so they touch only the price feeds; outside its market's hours a scheduled
// run fetches nothing at all.
// Usage: node nvda/run.mjs <stateDir> <mode> <symbol id>   (symbol config: nvda/symbols/<id>.json)
// Reads <stateDir>/sent-keys.txt (+ history.json for Taiwan); writes summary.json, run.json, alert-N.md/.key.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fetchPrices, fetchFinviz, fetchNews } from './fetch.mjs';
import { dueAlerts, buildMessage } from './alert.mjs';
import { replay, PRIORITY } from './evaluate.mjs';
import { stochRsi, stochSignal, stochRead, buyGrade } from './stochrsi.mjs';
import { longTermRead, longTermSeries } from './longterm.mjs';
import { marketNow, marketParts } from './markets.mjs';
import { findLevels } from './levels.mjs';

const dir = new URL('.', import.meta.url).pathname;
const round = x => (x === null ? null : Math.round(x * 100) / 100);
const [outDir, mode, id] = process.argv.slice(2);
if (!outDir || !mode || !id) throw new Error('usage: node nvda/run.mjs <stateDir> <status|test-alert|monitor> <symbol id>');
mkdirSync(outDir, { recursive: true });

const config = JSON.parse(readFileSync(`${dir}symbols/${id}.json`, 'utf8'));
const now = Math.floor(Date.now() / 1000);
const clock = marketNow(config.market, now);
// The schedule covers both markets; a symbol only needs runs from its open until its after-close message.
if (mode === 'monitor' && !(marketParts(config.market, now).weekday && clock.minutes >= clock.open - 15 && clock.minutes <= clock.close + 60)) {
  console.log(`${config.name}: market closed, nothing fetched`);
  process.exit(0);
}
// 450 days: Wilder's RSI needs a long warm-up to match TradingView, and the chart shows the 200-day average.
const fromDate = new Date((now - 450 * 86400) * 1000).toISOString().slice(0, 10);

const historyPath = `${outDir}/history.json`;
const cache = existsSync(historyPath) ? JSON.parse(readFileSync(historyPath, 'utf8')) : [];
const data = await fetchPrices(config, fromDate, now, cache);
if (data.cache) writeFileSync(historyPath, JSON.stringify(data.cache)); // Taiwan: next run fetches only new months
// Floors/ceilings are found from closed bars. The floor a close is judged against comes from the bars before it,
// so a close below the nearest floor reads as "broken" instead of moving the floor down with it.
const closedBars = data.bars.filter(b => !b.live);
const levels = findLevels(closedBars);
const activeFloor = findLevels(closedBars.slice(0, -1)).supports[0];
const { events: lineEvents, snapshot } = replay({ config: { ...config, support: activeFloor?.price ?? null }, bars: data.bars, now });
for (const e of lineEvents) if (e.type === 'SUPPORT_BROKEN') e.nextFloor = levels.supports[0]?.price ?? null;

const { k, d } = stochRsi(data.bars.map(b => b.close));
const lastBar = data.bars.at(-1);
// A K/D cross on a live bar can undo itself before the close, so only closed bars give a signal.
const signal = lastBar.live ? null : stochSignal(k, d);
const stoch = { k: round(k.at(-1)), d: round(d.at(-1)), read: stochRead(k, d), signal };
const events = [...lineEvents];
const lt = longTermRead(closedBars);
if (signal) events.push({ type: signal, key: `${signal}:${lastBar.date}`, barDate: lastBar.date, close: lastBar.close, low: lastBar.low, high: lastBar.high, line: snapshot.line, distancePct: snapshot.distancePct, k: stoch.k, d: stoch.d });
events.sort((a, b) => PRIORITY.indexOf(a.type) - PRIORITY.indexOf(b.type));
for (const e of events) e.grade = buyGrade(e.type, snapshot.phase, stoch.k, stoch.d);

const summary = {
  fetchedAt: new Date(now * 1000).toISOString(),
  events, snapshot, stoch, news: [], longTerm: lt, levels, dataCheck: data.check,
  lastBar: { date: lastBar.date, open: lastBar.open, high: lastBar.high, low: lastBar.low, close: lastBar.close, live: !!lastBar.live },
  name: config.name, clock: data.clock, sources: data.sources,
};
const keysPath = `${outDir}/sent-keys.txt`;
const sentKeys = existsSync(keysPath) ? readFileSync(keysPath, 'utf8').split('\n').filter(Boolean) : [];
const due = dueAlerts({ summary, sentKeys, mode });

if (due.length) {
  // Headlines are context only: a news outage must not stop a price alert, so it is reported, not thrown.
  summary.news = await fetchNews(config.newsQuery).catch(err => { console.error(`news unavailable: ${err.message}`); return []; });
  if (config.feed === 'nasdaq') await fetchFinviz(config.symbol, `${outDir}/finviz.png`).catch(err => console.error(`finviz unavailable: ${err.message}`));
  writeFileSync(`${outDir}/run.json`, JSON.stringify({ config, dataNote: data.sources.filter(x => x.label !== 'TradingView').map(x => x.label).join(' + '), bars: data.bars, stoch: { ...stoch, kSeries: k, dSeries: d }, longTerm: longTermSeries(data.bars), levels, events, snapshot, now }));
  due.forEach((alert, i) => {
    writeFileSync(`${outDir}/alert-${i}.md`, buildMessage({ summary, alert, sentKeys }));
    writeFileSync(`${outDir}/alert-${i}.key`, alert.record ? alert.key : '');
    console.log(`${config.name} due: ${alert.key}`);
  });
} else {
  console.log(`${config.name}: nothing due, skipped news, Finviz and chart`);
}
writeFileSync(`${outDir}/summary.json`, JSON.stringify(summary, null, 2)); // published to the nvda-data branch
