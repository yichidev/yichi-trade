// Long-term context for a buy-and-hold investor: the 50- and 200-day simple moving averages,
// the levels long-term money watches. Shown on the chart and in each message; they trigger no alerts.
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

export function longTermRead(bars) {
  const { sma50, sma200 } = longTermSeries(bars);
  const price = bars.at(-1).close, s = sma200.at(-1), f = sma50.at(-1);
  if (s === null) return { sma50: round(f), sma200: null, pctTo200: null, read: 'not enough history for the 200-day' };
  const pctTo200 = round(((price - s) / s) * 100);
  const side = price >= s ? 'above' : 'below';
  const cross = f === null ? '' : f > s ? ', 50-day above 200-day (long-term uptrend)' : ', 50-day below 200-day (long-term weak)';
  return { sma50: round(f), sma200: round(s), pctTo200, read: `${side} the 200-day${cross}` };
}
