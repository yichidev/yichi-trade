// Stochastic RSI exactly as TradingView's built-in "Stoch RSI 3 3 14 14 close":
// RSI(14, Wilder) -> stochastic of RSI over 14 bars -> %K = SMA(3) of that x100 -> %D = SMA(3) of %K.
// Needs ~100+ bars of history before the first value used, so Wilder's RSI settles to TradingView's.

export const DEFAULTS = { smoothK: 3, smoothD: 3, rsiLength: 14, stochLength: 14, oversold: 20, overbought: 80 };

function rsiWilder(closes, n) {
  const out = new Array(closes.length).fill(null);
  let gain = 0, loss = 0;
  for (let i = 1; i < closes.length; i++) {
    const ch = closes[i] - closes[i - 1];
    const g = Math.max(ch, 0), l = Math.max(-ch, 0);
    if (i <= n) { gain += g / n; loss += l / n; if (i < n) continue; }
    else { gain = (gain * (n - 1) + g) / n; loss = (loss * (n - 1) + l) / n; }
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

function sma(values, n) {
  return values.map((_, i) => {
    const w = values.slice(Math.max(0, i - n + 1), i + 1);
    return w.length === n && w.every(v => v !== null) ? w.reduce((a, b) => a + b, 0) / n : null;
  });
}

export function stochRsi(closes, o = DEFAULTS) {
  const rsi = rsiWilder(closes, o.rsiLength);
  const raw = rsi.map((r, i) => {
    const w = rsi.slice(Math.max(0, i - o.stochLength + 1), i + 1);
    if (r === null || w.length < o.stochLength || w.some(v => v === null)) return null;
    const lo = Math.min(...w), hi = Math.max(...w);
    return hi === lo ? 0 : ((r - lo) / (hi - lo)) * 100;
  });
  const k = sma(raw, o.smoothK);
  const d = sma(k, o.smoothD);
  return { k, d };
}

// Classic signals on the last bar: %K crossing %D inside the extreme zones.
export function stochSignal(k, d, o = DEFAULTS) {
  const i = k.length - 1;
  if (i < 1 || [k[i], d[i], k[i - 1], d[i - 1]].some(v => v === null)) return null;
  const crossUp = k[i - 1] <= d[i - 1] && k[i] > d[i];
  const crossDown = k[i - 1] >= d[i - 1] && k[i] < d[i];
  if (crossUp && Math.min(k[i - 1], d[i - 1]) < o.oversold) return 'STOCH_BUY';
  if (crossDown && Math.max(k[i - 1], d[i - 1]) > o.overbought) return 'STOCH_SELL';
  return null;
}

// Plain-words read of momentum, used to confirm or weaken a trend-line verdict.
export function stochRead(k, d, o = DEFAULTS) {
  const K = k.at(-1), D = d.at(-1);
  if (K === null || D === null) return 'not enough data';
  const zone = K >= o.overbought ? 'overbought' : K <= o.oversold ? 'oversold' : 'neutral';
  return `${zone}, momentum ${K > D ? 'rising (K above D)' : 'falling (K below D)'}`;
}

// How strong a buy setup is when the trend line and momentum are read together.
// Stoch RSI alone is not trusted: in the Oct–Nov 2026 downtrend it gave 7 buy crosses while price kept falling.
export function buyGrade(eventType, phase, K, D) {
  if (eventType === 'RETEST_HELD' || eventType === 'BUY_POINT') return K > D ? 'STRONG' : 'WEAKER';
  if (eventType === 'STOCH_BUY') return phase === 'WAITING' ? 'BOUNCE_ONLY' : 'SUPPORTING';
  return null;
}
