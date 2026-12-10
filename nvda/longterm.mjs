// Long-term layer for a buy-and-hold investor: the 50- and 200-day simple moving averages,
// the levels long-term money watches. Computed, not drawn by hand, so nothing to maintain.
// Signals use closed daily bars only (the caller drops a live bar).
const ADD_ZONE_PCT = 2; // within 2% above the 200-day while above it = classic long-term add zone
const round = x => (x === null ? null : Math.round(x * 100) / 100);

export function sma(values, n) {
  let sum = 0;
  return values.map((v, i) => {
    sum += v - (i >= n ? values[i - n] : 0);
    return i >= n - 1 ? sum / n : null;
  });
}

export function longTermSeries(bars) {
  const closes = bars.map(b => b.close);
  return { sma50: sma(closes, 50), sma200: sma(closes, 200) };
}

// Events on the newest bar, compared with the bar before it.
export function longTermEvents(bars) {
  const { sma50, sma200 } = longTermSeries(bars);
  const i = bars.length - 1;
  if (i < 1 || sma200[i - 1] === null) return [];
  const [b, p] = [bars[i], bars[i - 1]];
  const [s, ps, f, pf] = [sma200[i], sma200[i - 1], sma50[i], sma50[i - 1]];
  const types = [];
  if (pf < ps && f > s) types.push('GOLDEN_CROSS');
  if (pf > ps && f < s) types.push('DEATH_CROSS');
  if (p.close < ps && b.close >= s) types.push('LT_ABOVE_200');
  else if (p.close >= ps && b.close < s) types.push('LT_BELOW_200');
  else if (p.close >= ps && b.close >= s && b.low <= s * (1 + ADD_ZONE_PCT / 100) && p.low > ps * (1 + ADD_ZONE_PCT / 100)) types.push('LT_ADD_ZONE');
  return types.map(type => ({ type, key: `${type}:${b.date}`, barDate: b.date, close: b.close, low: b.low, high: b.high, sma50: round(f), sma200: round(s) }));
}

export function longTermRead(bars) {
  const { sma50, sma200 } = longTermSeries(bars);
  const price = bars.at(-1).close, s = sma200.at(-1), f = sma50.at(-1);
  if (s === null) return { sma50: round(f), sma200: null, pctTo200: null, read: 'not enough history for the 200-day' };
  const pctTo200 = round(((price - s) / s) * 100);
  const side = price >= s ? 'above' : 'below';
  const cross = f === null ? '' : f > s ? ', 50-day above 200-day (long-term uptrend)' : ', 50-day below 200-day (long-term weak)';
  return { sma50: round(f), sma200: round(s), pctTo200, read: `${side} the 200-day${cross}` };
}
