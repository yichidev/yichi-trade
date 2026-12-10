// Decides which Slack messages a run sends and writes their text. Plain rules, no AI.
// CLI: node nvda/alert.mjs <dir> <mode>   reads <dir>/summary.json and <dir>/sent-keys.txt,
// writes <dir>/alert-<n>.md and <dir>/alert-<n>.key for the workflow to post.
// mode: monitor (scheduled) | status (send the current state now) | test-alert (simulated signal).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CLOSE_DONE_MINUTES = 16 * 60 + 5; // 16:05 New York: the daily bar is final

const HEADLINES = {
  RETEST_HELD: '✅ RETEST SUCCESS', RETEST_FAILED: '❌ RETEST FAILED', BREAKOUT: '🚀 BREAKOUT',
  BUY_POINT: '🎯 BUY POINT NOW', BREAKOUT_LIVE: '🚀 BREAKING OUT NOW', RETEST_FAILING: '❌ RETEST FAILING NOW',
  RETEST_TOUCH: '👇 TOUCHING THE LINE',
  GOLDEN_CROSS: '🌟 GOLDEN CROSS (long-term)', DEATH_CROSS: '☠️ DEATH CROSS (long-term)',
  LT_ABOVE_200: '📈 BACK ABOVE 200-DAY (long-term)', LT_BELOW_200: '📉 BELOW 200-DAY (long-term)', LT_ADD_ZONE: '🧺 LONG-TERM ADD ZONE', APPROACHING: '👀 APPROACHING LINE', SUPPORT_BROKEN: '⚠️ SUPPORT BROKEN',
  NO_RETEST: '⌛ NO RETEST', STOCH_BUY: '🟢 STOCH RSI BUY SIGNAL', STOCH_SELL: '🔴 STOCH RSI SELL SIGNAL',
};
const GRADES = {
  STRONG: '💪 strongest case: line held + momentum rising',
  WEAKER: 'line held but momentum falling, weaker',
  SUPPORTING: 'momentum confirms the breakout',
  BOUNCE_ONLY: 'momentum bounce only, price still under the line',
};
const VERDICTS = {
  RETEST_FAILED: 'closed more than 1% back under the line', BREAKOUT: 'closed more than 1% above the line',
  RETEST_TOUCH: 'dipped to the line, now just under it; back above = buy point',
  BREAKOUT_LIVE: 'more than 1% above the line right now; the close confirms',
  RETEST_FAILING: 'more than 1% under the line right now; the close confirms', APPROACHING: 'within 3% under the line',
  SUPPORT_BROKEN: 'closed under support 124.50', NO_RETEST: '15 days without a retest, setup expired',
  STOCH_SELL: 'momentum turning down from overbought',
  GOLDEN_CROSS: '50-day average crossed above the 200-day: long-term trend turning up',
  DEATH_CROSS: '50-day average crossed below the 200-day: long-term trend weakening',
  LT_ABOVE_200: 'closed back above the 200-day average',
  LT_BELOW_200: 'closed below the 200-day average',
  LT_ADD_ZONE: 'pulled back to within 2% of the 200-day and held above it',
};
const NEXT = {
  WAITING: s => `a close above the line (~${s.snapshot.line})`,
  BROKEN_OUT: () => 'a pullback to the line (the retest)',
  RETESTING: () => 'the next close decides the retest',
  HELD: () => 'retest held, setup complete',
  EXPIRED: () => 'setup expired, waiting for a new breakout',
};

export function dueAlerts({ summary, sentKeys, mode }) {
  const date = summary.nyTime.date;
  if (mode === 'status') return [{ key: `STATUS:${date}`, kind: 'status', record: false }];
  if (mode === 'test-alert') return [{ key: `TEST:${date}`, kind: 'test', record: false }];
  if (mode !== 'monitor') throw new Error(`unknown mode ${mode}`);

  const fresh = (key, kind) => (sentKeys.includes(key) ? [] : [{ key, kind, record: true }]);
  if (!summary.dataCheck.ok) return fresh(`MISMATCH:${date}`, 'mismatch');
  const closed = !summary.nyTime.inSession && summary.nyTime.minutes >= CLOSE_DONE_MINUTES
    && summary.lastBar.date === date && !summary.lastBar.live; // a holiday has no bar for today
  return [...summary.events.flatMap(e => fresh(e.key, 'event')), ...(closed ? fresh(`DAILY:${date}`, 'daily') : [])];
}

function title(summary, alert, sentKeys) {
  const event = summary.events.find(e => e.key === alert.key) ?? summary.events[0];
  if (alert.kind === 'mismatch') return `*NVDA ⚠️ DATA MISMATCH* — ${summary.dataCheck.detail}. No verdict this run.`;
  if (alert.kind === 'test') return `🧪 *TEST — NVDA ${HEADLINES.BUY_POINT}* — ${GRADES.STRONG} (simulated, not a real signal)`;
  if (alert.kind === 'daily') {
    const today = sentKeys.filter(k => k.endsWith(`:${summary.nyTime.date}`) && HEADLINES[k.split(':')[0]]);
    return `*NVDA 📊 DAILY CLOSE* — ${today.length ? `signals today: ${today.map(k => HEADLINES[k.split(':')[0]]).join(', ')}` : 'no signal today'}`;
  }
  if (alert.kind === 'event') return `*NVDA ${HEADLINES[event.type]}* — ${GRADES[event.grade] ?? VERDICTS[event.type] ?? ''}`;
  return `*NVDA ⏳ STATUS — ${summary.snapshot.phase}*${event ? ` — today: ${HEADLINES[event.type]}` : ' — no signal'}`;
}

function longTermLine(lt) {
  if (!lt?.sma200) return '• Long-term: not enough history';
  return `• Long-term: 200-day ${lt.sma200} (${lt.pctTo200 > 0 ? '+' : ''}${lt.pctTo200}%) · 50-day ${lt.sma50} — ${lt.read}`;
}

export function buildMessage({ summary, alert, sentKeys }) {
  const { snapshot: s, stoch, lastBar: b, sources: src } = summary;
  const sign = s.distancePct > 0 ? '+' : '';
  const news = summary.news?.length ? summary.news.map(n => `<${n.url}|${n.title.replace(/[<>|]/g, '')}>`).join(' · ') : 'no headlines found';
  return [
    title(summary, alert, sentKeys),
    `• ${b.live ? 'Price' : 'Close'} ${b.close} vs line ${s.line} (${sign}${s.distancePct}%) · low ${b.low} · ${b.date}${b.live ? ' (live)' : ''}`,
    `• Stoch RSI ${stoch.k}/${stoch.d} — ${stoch.read}`,
    longTermLine(summary.longTerm),
    `• News: ${news}`,
    `• Next: ${(NEXT[s.phase] ?? (() => s.phase))(summary)}`,
    `<${src.nasdaqHistory}|Nasdaq> · <${src.cnbc}|CNBC ${summary.dataCheck.ok ? '✓' : '✗'}> · <${src.finviz}|Finviz> · <${src.tradingview}|TradingView> · _not financial advice_`,
  ].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, mode] = process.argv.slice(2);
  const summary = JSON.parse(readFileSync(`${dir}/summary.json`, 'utf8'));
  const keysPath = `${dir}/sent-keys.txt`;
  const sentKeys = existsSync(keysPath) ? readFileSync(keysPath, 'utf8').split('\n').filter(Boolean) : [];
  dueAlerts({ summary, sentKeys, mode }).forEach((alert, i) => {
    writeFileSync(`${dir}/alert-${i}.md`, buildMessage({ summary, alert, sentKeys }));
    writeFileSync(`${dir}/alert-${i}.key`, alert.record ? alert.key : '');
    console.log(`due: ${alert.key}`);
  });
}
