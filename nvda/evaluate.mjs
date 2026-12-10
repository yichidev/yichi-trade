// Decides whether NVDA did something worth a message, relative to the downtrend line.
// Pure logic, no I/O: evaluate() steps a state machine; replay() re-derives it from all bars on every run.
//
// States: WAITING (below line) -> BROKEN_OUT (closed above) -> RETESTING (touched, verdict pending)
//         -> HELD (success, monitoring done) | back to WAITING (retest failed) | EXPIRED (no retest in window)
// Verdicts (BREAKOUT, RETEST_HELD, RETEST_FAILED) are taken only on CLOSED daily bars.
// During the session the same tests run on the live bar so the user hears at the moment it happens:
// BREAKOUT_LIVE, BUY_POINT (dipped to the line after a breakout and back above it), RETEST_FAILING.
// The close then confirms or not.

const SESSION_SECONDS = 6.5 * 3600; // 09:30 -> 16:00 ET; daily bar time is the session open

export function lineAt(line, t) {
  const slope = (line.p2.price - line.p1.price) / (line.p2.time - line.p1.time);
  return line.p1.price + slope * (t - line.p1.time);
}

const pct = (price, ref) => ((price - ref) / ref) * 100;
const round = x => Math.round(x * 100) / 100;

function etParts(t) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  const p = Object.fromEntries(f.formatToParts(new Date(t * 1000)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

export function isBarClosed(bar, now) {
  const b = etParts(bar.time), n = etParts(now);
  return b.date < n.date || (b.date === n.date && n.minutes >= 16 * 60);
}

export function initialState() {
  return { phase: 'WAITING', lastClosedBarTime: 0, approachFlagged: false, supportBroken: false, breakoutTime: null, liveSent: {} };
}

export function evaluate({ config, state, bars, now }) {
  if (!Array.isArray(bars) || bars.length === 0) throw new Error('no bars');
  const s = { ...initialState(), ...state };
  const events = [];
  const emit = (type, bar, t, extra = {}) => {
    const line = lineAt(config.line, t);
    events.push({ type, barDate: etParts(bar.time).date, close: bar.close, low: bar.low, high: bar.high, line: round(line), distancePct: round(pct(bar.close, line)), ...extra });
  };

  const sorted = [...bars].sort((a, b) => a.time - b.time);
  // Closed bars newer than the last one processed: catches up after missed runs (Mac asleep).
  for (const bar of sorted.filter(b => isBarClosed(b, now) && b.time > s.lastClosedBarTime)) {
    const t = bar.time + SESSION_SECONDS;
    const line = lineAt(config.line, t);
    const touched = bar.low <= line * (1 + config.retestTouchPct / 100);
    const failed = bar.close < line * (1 - config.failPct / 100);

    if (s.phase === 'WAITING') {
      if (bar.close > line * (1 + config.breakoutPct / 100)) {
        s.phase = 'BROKEN_OUT'; s.breakoutTime = bar.time; s.approachFlagged = false;
        emit('BREAKOUT', bar, t);
      }
    } else if (s.phase === 'BROKEN_OUT' || s.phase === 'RETESTING') {
      const daysSinceBreakout = (bar.time - s.breakoutTime) / 86400;
      if (failed) {
        s.phase = 'WAITING'; s.breakoutTime = null;
        emit('RETEST_FAILED', bar, t);
      } else if ((touched || s.phase === 'RETESTING') && bar.close >= line) {
        s.phase = 'HELD';
        emit('RETEST_HELD', bar, t);
      } else if (touched) {
        s.phase = 'RETESTING'; // closed just under the line but within tolerance: next close decides
      } else if (daysSinceBreakout > config.retestWindowDays) {
        s.phase = 'EXPIRED';
        emit('NO_RETEST', bar, t);
      }
    }

    if (bar.close < config.support && !s.supportBroken) { s.supportBroken = true; emit('SUPPORT_BROKEN', bar, t, { support: config.support }); }
    else if (bar.close >= config.support) s.supportBroken = false;

    s.lastClosedBarTime = bar.time;
  }

  // Live alerts on the bar still trading, each at most once per day.
  const live = sorted[sorted.length - 1];
  if (!isBarClosed(live, now)) {
    const line = lineAt(config.line, now);
    const dist = pct(live.close, line);
    const today = etParts(now).date;
    const once = type => {
      if (s.liveSent[type] === today) return;
      s.liveSent = { ...s.liveSent, [type]: today };
      emit(type, live, now);
    };
    if (s.phase === 'WAITING') {
      if (dist > config.breakoutPct) once('BREAKOUT_LIVE');
      else if (dist < 0 && -dist <= config.approachPct && !s.approachFlagged) { s.approachFlagged = true; emit('APPROACHING', live, now); }
      else if (-dist > config.resetApproachPct) s.approachFlagged = false;
    } else if (s.phase === 'BROKEN_OUT' || s.phase === 'RETESTING') {
      const touched = live.low <= line * (1 + config.retestTouchPct / 100);
      if (dist < -config.failPct) once('RETEST_FAILING');
      else if (touched && live.close >= line) once('BUY_POINT');
      else if (touched) once('RETEST_TOUCH');
    }
  }

  const lineNow = lineAt(config.line, now);
  return { events, state: s, snapshot: { phase: s.phase, price: live.close, line: round(lineNow), distancePct: round(pct(live.close, lineNow)), support: config.support, resistance: config.resistance } };
}

// STOCH_* (stochrsi.mjs) and the long-term ones (longterm.mjs) are added in run.mjs; listed here so all events share one order.
export const PRIORITY = ['RETEST_HELD', 'RETEST_FAILED', 'BREAKOUT', 'SUPPORT_BROKEN', 'NO_RETEST', 'BUY_POINT', 'RETEST_FAILING', 'BREAKOUT_LIVE', 'GOLDEN_CROSS', 'DEATH_CROSS', 'LT_ABOVE_200', 'LT_BELOW_200', 'LT_ADD_ZONE', 'STOCH_BUY', 'STOCH_SELL', 'RETEST_TOUCH', 'APPROACHING'];

// Runs keep no state machine memory, so every run replays all bars since the line's first point.
// Only events on the newest bar are news; older ones were reported by earlier runs.
// Each event carries a key (type:date) so the caller can skip ones it already sent.
export function replay({ config, bars, now }) {
  const start = { ...initialState(), lastClosedBarTime: config.line.p1.time - 1 };
  const { events, snapshot } = evaluate({ config, state: start, bars, now });
  const newest = bars.reduce((a, b) => (b.time > a.time ? b : a));
  const latestDate = etParts(newest.time).date;
  const current = events
    .filter(e => e.barDate === latestDate)
    .map(e => ({ ...e, key: `${e.type}:${e.barDate}` }))
    .sort((a, b) => PRIORITY.indexOf(a.type) - PRIORITY.indexOf(b.type));
  return { events: current, snapshot };
}
