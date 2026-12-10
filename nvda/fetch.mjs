// Fetches what a run needs from free public sources and cross-checks them.
// US: Nasdaq = the data the verdict uses (it matched TradingView to the cent); Taiwan: TWSE, the exchange itself.
// CNBC = independent check of the previous close; Finviz = independent chart image (US only).
import { MARKETS, marketNow, sessionOpenUnix as marketOpenUnix } from './markets.mjs';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const MISMATCH_PCT = 0.3;

export function sourceUrls(cfg) {
  const tv = { label: 'TradingView', url: `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(cfg.tradingview)}` };
  if (cfg.feed === 'twse') return [
    { label: 'TWSE', url: `https://www.twse.com.tw/en/trading/historical/stock-day.html` },
    { label: 'CNBC', url: `https://www.cnbc.com/quotes/${cfg.cnbc}`, check: true },
    tv,
  ];
  const kind = cfg.assetclass === 'etf' ? 'etf' : 'stocks';
  return [
    { label: 'Nasdaq', url: `https://www.nasdaq.com/market-activity/${kind}/${cfg.symbol.toLowerCase()}/historical` },
    { label: 'CNBC', url: `https://www.cnbc.com/quotes/${cfg.symbol}`, check: true },
    { label: 'Finviz', url: `https://finviz.com/quote.ashx?t=${cfg.symbol}&p=d` },
    tv,
  ];
}

function finvizImageUrl(symbol) {
  return `https://charts2-node.finviz.com/chart?w=1100&h=520&bw=2&bm=1&bb=1&t=${symbol}&tf=d&s=linear&pm=0&am=0&ct=candle_stick`;
}

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.json();
}

const money = s => Number(String(s).replace(/[$,]/g, ''));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cnbcQuote = async symbol => (await getJson(`https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${symbol}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`)).FormattedQuoteResult.FormattedQuote[0];

// US helpers kept by name: the NVDA tests and the Nasdaq feed use the New York clock.
export const sessionOpenUnix = isoDate => marketOpenUnix('us', isoDate);
export const nyNow = now => marketNow('us', now);

export function parseNasdaqHistory(rows) {
  return rows.map(r => {
    const [mm, dd, yyyy] = r.date.split('/');
    const date = `${yyyy}-${mm}-${dd}`;
    return { date, time: sessionOpenUnix(date), open: money(r.open), high: money(r.high), low: money(r.low), close: money(r.close) };
  }).sort((a, b) => a.time - b.time);
}

// CNBC's previous close must equal the main feed's close for the same day; otherwise one feed is wrong.
export function crossCheck(bars, cnbcPrevClose, today, feed = 'Nasdaq') {
  const ref = [...bars].reverse().find(b => b.date < today);
  if (!ref) return { ok: false, detail: `no ${feed} bar before today to compare` };
  const diffPct = Math.abs(cnbcPrevClose - ref.close) / ref.close * 100;
  return { ok: diffPct <= MISMATCH_PCT, detail: `${feed} close ${ref.date} = ${ref.close}, CNBC previous close = ${cnbcPrevClose} (diff ${diffPct.toFixed(2)}%)` };
}

// Daily history lags: today's bar is missing during the session and for a while after the close.
// CNBC's regular-session fields (not the extended-hours ones) fill the gap.
export function todayBarFromCnbc(q, bars, clock, market = 'us') {
  const traded = clock.minutes >= (clock.open ?? MARKETS[market].open) && q.last_time?.startsWith(clock.date) && money(q.high) > 0;
  if (!traded || bars.at(-1).date >= clock.date) return null;
  const last = money(q.last);
  return { date: clock.date, time: marketOpenUnix(market, clock.date), open: money(q.open), high: Math.max(money(q.high), last), low: Math.min(money(q.low), last), close: last, live: clock.inSession };
}

// US feed (runs every 15 min): Nasdaq history + CNBC's live quote, cross-checked against each other.
async function fetchNasdaq(cfg, fromDate, now) {
  const clock = marketNow('us', now);
  const [hist, q] = await Promise.all([
    getJson(`https://api.nasdaq.com/api/quote/${cfg.symbol}/historical?assetclass=${cfg.assetclass}&fromdate=${fromDate}&todate=${clock.date}&limit=400`),
    cnbcQuote(cfg.symbol),
  ]);
  const rows = hist?.data?.tradesTable?.rows;
  if (!rows?.length) throw new Error('Nasdaq history empty');
  const bars = parseNasdaqHistory(rows);
  const check = crossCheck(bars, money(q.previous_day_closing), clock.date);
  const live = todayBarFromCnbc(q, bars, clock);
  return { bars: live ? [...bars, live] : bars, check, clock };
}

// TWSE's English monthly table: [date "2026/12/10", volume, value, open, high, low, close, ...]; "--" = no trade.
export function parseTwseMonth(json) {
  if (json?.stat !== 'OK' || !Array.isArray(json.data)) return [];
  return json.data.filter(r => !String(r[3]).includes('-')).map(r => {
    const date = r[0].replaceAll('/', '-');
    return { date, time: marketOpenUnix('tw', date), open: money(r[3]), high: money(r[4]), low: money(r[5]), close: money(r[6]) };
  });
}

// Months to fetch: everything since the newest cached bar's month (15 months on a cold start).
export function twseMonths(cachedBars, today, coldMonths = 15) {
  const [y, m] = today.split('-').map(Number);
  const startIso = cachedBars.length ? cachedBars.at(-1).date : null;
  const months = [];
  for (let i = coldMonths - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    const ym = d.toISOString().slice(0, 7);
    if (!startIso || ym >= startIso.slice(0, 7)) months.push(ym.replace('-', '') + '01');
  }
  return months;
}

// MIS is TWSE's live board: z = last trade ("-" between trades), o/h/l, d = YYYYMMDD.
export function todayBarFromMis(mis, cnbcLast, bars, clock) {
  const date = mis?.d ? `${mis.d.slice(0, 4)}-${mis.d.slice(4, 6)}-${mis.d.slice(6)}` : null;
  if (date !== clock.date || clock.minutes < clock.open || bars.at(-1)?.date >= date) return null;
  const last = Number(mis.z) > 0 ? Number(mis.z) : cnbcLast;
  if (!(last > 0) || !(Number(mis.h) > 0)) return null;
  return { date, time: marketOpenUnix('tw', date), open: Number(mis.o), high: Math.max(Number(mis.h), last), low: Math.min(Number(mis.l), last), close: last, live: clock.inSession };
}

// Taiwan feed: official TWSE daily table (cached between runs: only new months are fetched) + MIS live board,
// cross-checked with CNBC's Taiwan quote. TWSE blocks bursts, so monthly requests are spaced out.
async function fetchTwse(cfg, now, cache) {
  const clock = marketNow('tw', now);
  const byDate = new Map(cache.map(b => [b.date, b]));
  for (const [i, month] of twseMonths(cache, clock.date).entries()) {
    if (i) await sleep(2500);
    for (const b of parseTwseMonth(await getJson(`https://www.twse.com.tw/rwd/en/afterTrading/STOCK_DAY?date=${month}&stockNo=${cfg.symbol}&response=json`))) byDate.set(b.date, b);
  }
  const bars = [...byDate.values()].sort((a, b) => a.time - b.time);
  if (!bars.length) throw new Error('TWSE history empty');
  const [mis, q] = await Promise.all([
    getJson(`https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=tse_${cfg.symbol}.tw&json=1&delay=0`).then(j => j.msgArray?.[0]),
    cnbcQuote(cfg.cnbc),
  ]);
  const check = crossCheck(bars, money(q.previous_day_closing), clock.date, 'TWSE');
  const live = todayBarFromMis(mis, money(q.last), bars, clock);
  return { bars: live ? [...bars, live] : bars, check, clock, cache: bars };
}

// Prices only (runs every 15 min). cache = previously fetched closed bars (Taiwan feed only).
export async function fetchPrices(cfg, fromDate, now, cache = []) {
  const data = cfg.feed === 'twse' ? await fetchTwse(cfg, now, cache) : await fetchNasdaq(cfg, fromDate, now);
  return { ...data, sources: sourceUrls(cfg) };
}

// Finviz's own chart picture (US symbols only), an independent check; fetched only when a message goes out.
export async function fetchFinviz(symbol, out) {
  const res = await fetch(finvizImageUrl(symbol), { headers: { 'User-Agent': UA } });
  if (!res.ok) return null;
  const { writeFileSync } = await import('node:fs');
  writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  return out;
}

// Headlines instead of an AI-picked "reason": Google News RSS, newest first. The reader judges the cause.
export const newsFeedUrl = query => `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} when:2d`)}&hl=en-US&gl=US&ceid=US:en`;

const unescapeXml = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();

export function parseNewsRss(xml, n = 2) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => ({
    title: unescapeXml(it.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ''),
    url: unescapeXml(it.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? ''),
    at: Date.parse(it.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '') || 0,
  })).filter(i => i.title && i.url);
  return items.sort((a, b) => b.at - a.at).slice(0, n).map(({ title, url }) => ({ title, url }));
}

export async function fetchNews(query) {
  const res = await fetch(newsFeedUrl(query), { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} from news.google.com`);
  return parseNewsRss(await res.text());
}
