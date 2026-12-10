// One monitor run: fetch data -> replay the retest rules -> draw the evidence chart.
// Prints a JSON summary (also written to <outDir>/summary.json) for alert.mjs.
// Usage: node nvda/run.mjs [outDir]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fetchAll, fetchNews } from './fetch.mjs';
import { replay, PRIORITY } from './evaluate.mjs';
import { stochRsi, stochSignal, stochRead, buyGrade } from './stochrsi.mjs';
import { longTermEvents, longTermRead, longTermSeries } from './longterm.mjs';

const dir = new URL('.', import.meta.url).pathname;
const round = x => (x === null ? null : Math.round(x * 100) / 100);
const outDir = process.argv[2] ?? '/tmp/nvda-run';
mkdirSync(outDir, { recursive: true });

const config = JSON.parse(readFileSync(dir + 'config.json', 'utf8'));
const now = Math.floor(Date.now() / 1000);
// 450 days: Wilder's RSI needs a long warm-up to match TradingView, and the chart shows the 200-day average.
const fromDate = new Date((now - 450 * 86400) * 1000).toISOString().slice(0, 10);

const data = await fetchAll('NVDA', fromDate, now, `${outDir}/finviz.png`);
const { events: lineEvents, snapshot } = replay({ config, bars: data.bars, now });
// Headlines are context only: a news outage must not stop a price alert, so it is reported, not thrown.
const news = await fetchNews('NVDA').catch(err => { console.error(`news unavailable: ${err.message}`); return []; });

const { k, d } = stochRsi(data.bars.map(b => b.close));
const lastBar = data.bars.at(-1);
// A K/D cross on a live bar can undo itself before the close, so only closed bars give a signal.
const signal = lastBar.live ? null : stochSignal(k, d);
const stoch = { k: round(k.at(-1)), d: round(d.at(-1)), read: stochRead(k, d), signal };
const events = [...lineEvents];
const closedBars = lastBar.live ? data.bars.slice(0, -1) : data.bars;
const lt = longTermRead(closedBars);
if (!lastBar.live) events.push(...longTermEvents(data.bars));
if (signal) events.push({ type: signal, key: `${signal}:${lastBar.date}`, barDate: lastBar.date, close: lastBar.close, low: lastBar.low, high: lastBar.high, line: snapshot.line, distancePct: snapshot.distancePct, k: stoch.k, d: stoch.d });
events.sort((a, b) => PRIORITY.indexOf(a.type) - PRIORITY.indexOf(b.type));
for (const e of events) e.grade = buyGrade(e.type, snapshot.phase, stoch.k, stoch.d);

const runPath = `${outDir}/run.json`;
writeFileSync(runPath, JSON.stringify({ config, bars: data.bars, stoch: { ...stoch, kSeries: k, dSeries: d }, longTerm: longTermSeries(data.bars), events, snapshot, now }));
const chart = `${outDir}/nvda_chart.png`;
execFileSync(process.env.PYTHON ?? 'python3', [dir + 'chart.py', runPath, chart], { stdio: 'inherit' });

const summary = JSON.stringify({
  fetchedAt: new Date(now * 1000).toISOString(),
  events, snapshot, stoch, news, longTerm: lt, dataCheck: data.check,
  lastBar: { date: lastBar.date, open: lastBar.open, high: lastBar.high, low: lastBar.low, close: lastBar.close, live: !!lastBar.live },
  nyTime: data.ny, files: { chart, finviz: data.finviz }, sources: data.sources,
}, null, 2);
writeFileSync(`${outDir}/summary.json`, summary); // input of alert.mjs; also published to the nvda-data branch
console.log(summary);
