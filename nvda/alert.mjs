// Decides which Slack messages a run sends and writes their text. Plain rules, no AI.
// Used by run.mjs, which writes alert-<n>.md / .key for the workflow to post.
// mode: monitor (scheduled) | status (send the current state now) | test-alert (simulated signal).

const CLOSE_DONE_AFTER = 5; // minutes after the market's close: the daily bar is final

const HEADLINES = {
  RETEST_HELD: '✅ RETEST SUCCESS', RETEST_FAILED: '❌ RETEST FAILED', BREAKOUT: '🚀 BREAKOUT',
  BUY_POINT: '🎯 BUY POINT NOW', BREAKOUT_LIVE: '🚀 BREAKING OUT NOW', RETEST_FAILING: '❌ RETEST FAILING NOW',
  RETEST_TOUCH: '👇 TOUCHING THE LINE', APPROACHING: '👀 APPROACHING LINE', SUPPORT_BROKEN: '⚠️ SUPPORT BROKEN',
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
  SUPPORT_BROKEN: 'closed under the nearest floor', NO_RETEST: '15 days without a retest, setup expired',
  STOCH_SELL: 'momentum turning down from overbought',
};
const NEXT = {
  WAITING: s => `a close above the line (~${s.snapshot.line})`,
  BROKEN_OUT: () => 'a pullback to the line (the retest)',
  RETESTING: () => 'the next close decides the retest',
  HELD: () => 'retest held, setup complete',
  EXPIRED: () => 'setup expired, waiting for a new breakout',
};

export function dueAlerts({ summary, sentKeys, mode }) {
  const date = summary.clock.date;
  if (mode === 'status') return [{ key: `STATUS:${date}`, kind: 'status', record: false }];
  if (mode === 'test-alert') return [{ key: `TEST:${date}`, kind: 'test', record: false }];
  if (mode !== 'monitor') throw new Error(`unknown mode ${mode}`);

  const fresh = (key, kind) => (sentKeys.includes(key) ? [] : [{ key, kind, record: true }]);
  if (!summary.dataCheck.ok) return fresh(`MISMATCH:${date}`, 'mismatch');
  const closed = !summary.clock.inSession && summary.clock.minutes >= summary.clock.close + CLOSE_DONE_AFTER
    && summary.lastBar.date === date && !summary.lastBar.live; // a holiday has no bar for today
  return [...summary.events.flatMap(e => fresh(e.key, 'event')), ...(closed ? fresh(`DAILY:${date}`, 'daily') : [])];
}

function title(summary, alert, sentKeys) {
  const event = summary.events.find(e => e.key === alert.key) ?? summary.events[0];
  if (alert.kind === 'mismatch') return `*${summary.name} ⚠️ DATA MISMATCH* — ${summary.dataCheck.detail}. No verdict this run.`;
  if (alert.kind === 'test') return `🧪 *TEST — ${summary.name} ${HEADLINES.BUY_POINT}* — ${GRADES.STRONG} (simulated, not a real signal)`;
  if (alert.kind === 'daily') {
    const today = sentKeys.filter(k => k.endsWith(`:${summary.clock.date}`) && HEADLINES[k.split(':')[0]]);
    return `*${summary.name} 📊 DAILY CLOSE* — ${today.length ? `signals today: ${today.map(k => HEADLINES[k.split(':')[0]]).join(', ')}` : 'no signal today'}`;
  }
  if (alert.kind === 'event') return `*${summary.name} ${HEADLINES[event.type]}* — ${GRADES[event.grade] ?? VERDICTS[event.type] ?? ''}`;
  return `*${summary.name} ⏳ STATUS — ${summary.snapshot.phase}*${event ? ` — today: ${HEADLINES[event.type]}` : ' — no signal'}`;
}

// "124.5 (2×)": touches = how often the price turned there; more touches = a floor more people watch.
function levelsLine(lv) {
  if (!lv) return '• Floors: n/a';
  const fmt = l => `${l.price} (${l.touches}×)`;
  return `• Floors: ${lv.supports.map(fmt).join(' · ') || 'none in the last year'} | Ceilings: ${lv.resistances.map(fmt).join(' · ') || 'none in the last year'}`;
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
    levelsLine(summary.levels),
    longTermLine(summary.longTerm),
    `• News: ${news}`,
    `• Next: ${(NEXT[s.phase] ?? (() => s.phase))(summary)}`,
    [...src.map(x => `<${x.url}|${x.label}${x.check ? (summary.dataCheck.ok ? ' ✓' : ' ✗') : ''}>`), '_not financial advice_'].join(' · '),
  ].join('\n');
}
