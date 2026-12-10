// Fetches everything a run needs from free public sources and cross-checks them.
// Nasdaq = the data the verdict uses (it matched TradingView to the cent);
// CNBC = independent check of the previous close; Finviz = independent online chart image.

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const MISMATCH_PCT = 0.3;

export const sourceUrls = symbol => ({
  nasdaqHistory: `https://www.nasdaq.com/market-activity/stocks/${symbol.toLowerCase()}/historical`,
  nasdaqQuote: `https://www.nasdaq.com/market-activity/stocks/${symbol.toLowerCase()}`,
  cnbc: `https://www.cnbc.com/quotes/${symbol}`,
  finviz: `https://finviz.com/quote.ashx?t=${symbol}&p=d`,
  tradingview: `https://www.tradingview.com/chart/?symbol=NASDAQ%3A${symbol}`,
  finvizImage: finvizImageUrl(symbol), // Finviz's own image link: Slack can show it inline without us re-hosting it
});

function finvizImageUrl(symbol) {
  return `https://charts2-node.finviz.com/chart?w=1100&h=520&bw=2&bm=1&bb=1&t=${symbol}&tf=d&s=linear&pm=0&am=0&ct=candle_stick`;
}

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.json();
}

const money = s => Number(String(s).replace(/[$,]/g, ''));

// Unix time of 09:30 New York on a calendar date; daily bars are stamped with the session open.
export function sessionOpenUnix(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 9, 30) / 1000;
  const nyHour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hour12: false }).format(new Date(guess * 1000)));
  return guess + (9 - nyHour) * 3600;
}

export function nyNow(now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false })
    .formatToParts(new Date(now * 1000)).map(x => [x.type, x.value]));
  const minutes = Number(p.hour) * 60 + Number(p.minute);
  const weekday = !['Sat', 'Sun'].includes(p.weekday);
  return { date: `${p.year}-${p.month}-${p.day}`, minutes, inSession: weekday && minutes >= 570 && minutes < 960 };
}

export function parseNasdaqHistory(rows) {
  return rows.map(r => {
    const [mm, dd, yyyy] = r.date.split('/');
    const date = `${yyyy}-${mm}-${dd}`;
    return { date, time: sessionOpenUnix(date), open: money(r.open), high: money(r.high), low: money(r.low), close: money(r.close) };
  }).sort((a, b) => a.time - b.time);
}

// CNBC's previous close must equal Nasdaq's close for the same day; otherwise one feed is wrong.
export function crossCheck(nasdaqBars, cnbcPrevClose, todayNy) {
  const ref = [...nasdaqBars].reverse().find(b => b.date < todayNy);
  if (!ref) return { ok: false, detail: 'no Nasdaq bar before today to compare' };
  const diffPct = Math.abs(cnbcPrevClose - ref.close) / ref.close * 100;
  return { ok: diffPct <= MISMATCH_PCT, detail: `Nasdaq close ${ref.date} = ${ref.close}, CNBC previous close = ${cnbcPrevClose} (diff ${diffPct.toFixed(2)}%)` };
}

// Nasdaq's daily history lags: today's bar is missing during the session and for a while after
// the close. CNBC's regular-session fields (not the extended-hours ones) fill the gap.
export function todayBarFromCnbc(q, bars, ny) {
  const traded = ny.minutes >= 570 && q.last_time?.startsWith(ny.date) && Number(q.high) > 0;
  if (!traded || bars.at(-1).date >= ny.date) return null;
  const last = Number(q.last);
  return { date: ny.date, time: sessionOpenUnix(ny.date), open: Number(q.open), high: Math.max(Number(q.high), last), low: Math.min(Number(q.low), last), close: last, live: ny.inSession };
}

// Prices only (runs every 15 min): Nasdaq history + CNBC's live quote, cross-checked against each other.
export async function fetchPrices(symbol, fromDate, now) {
  const ny = nyNow(now);
  const base = 'https://api.nasdaq.com/api/quote/' + symbol;
  const [hist, cnbc] = await Promise.all([
    getJson(`${base}/historical?assetclass=stocks&fromdate=${fromDate}&todate=${ny.date}&limit=400`),
    getJson(`https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${symbol}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`),
  ]);
  const rows = hist?.data?.tradesTable?.rows;
  if (!rows?.length) throw new Error('Nasdaq history empty');
  const bars = parseNasdaqHistory(rows);
  const q = cnbc.FormattedQuoteResult.FormattedQuote[0];
  const check = crossCheck(bars, Number(q.previous_day_closing), ny.date);
  const live = todayBarFromCnbc(q, bars, ny);
  return { bars: live ? [...bars, live] : bars, live, check, ny, sources: sourceUrls(symbol) };
}

// Finviz's own chart picture, an independent check; fetched only when a message goes out. Returns the path or null.
export async function fetchFinviz(symbol, out) {
  const res = await fetch(finvizImageUrl(symbol), { headers: { 'User-Agent': UA } });
  if (!res.ok) return null;
  const { writeFileSync } = await import('node:fs');
  writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  return out;
}

// Headlines instead of an AI-picked "reason": Google News RSS, newest first. The reader judges the cause.
export const newsFeedUrl = symbol => `https://news.google.com/rss/search?q=${encodeURIComponent(`${symbol} Nvidia stock when:2d`)}&hl=en-US&gl=US&ceid=US:en`;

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

export async function fetchNews(symbol) {
  const res = await fetch(newsFeedUrl(symbol), { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} from news.google.com`);
  return parseNewsRss(await res.text());
}
