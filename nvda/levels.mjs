// Automatic support (floors) and resistance (ceilings): where the price turned before.
// A swing low is the lowest low within `window` bars on both sides; lows within `mergePct` of each other are one
// level, and each of them is a touch (more touches = more people watch it). Recomputed from closed bars every run,
// so a broken floor drops out of the floors and shows up as a ceiling by itself.
const round = x => Math.round(x * 100) / 100;

export function swingPoints(bars, window) {
  const lows = [], highs = [];
  for (let i = window; i < bars.length - window; i++) {
    const left = bars.slice(i - window, i), right = bars.slice(i + 1, i + window + 1);
    const b = bars[i];
    // strict on the left, inclusive on the right: a flat bottom counts once, at its first bar
    if (left.every(x => x.low > b.low) && right.every(x => x.low >= b.low)) lows.push({ price: b.low, date: b.date });
    if (left.every(x => x.high < b.high) && right.every(x => x.high <= b.high)) highs.push({ price: b.high, date: b.date });
  }
  return { lows, highs };
}

export function clusterLevels(points, mergePct) {
  const groups = [];
  for (const p of [...points].sort((a, b) => a.price - b.price)) {
    const g = groups.at(-1);
    if (g && (p.price - g[0].price) / g[0].price * 100 <= mergePct) g.push(p);
    else groups.push([p]);
  }
  return groups.map(g => ({
    price: round(g.reduce((s, p) => s + p.price, 0) / g.length),
    touches: g.length,
    last: g.map(p => p.date).sort().at(-1),
  }));
}

// bars: closed daily bars only. Floors below the last close (nearest first), ceilings above it (nearest first).
export function findLevels(bars, { window = 5, lookback = 250, mergePct = 1.5, floors = 3, ceilings = 2 } = {}) {
  const recent = bars.slice(-lookback);
  const ref = recent.at(-1).close;
  const { lows, highs } = swingPoints(recent, window);
  const levels = clusterLevels([...lows, ...highs], mergePct);
  return {
    ref,
    supports: levels.filter(l => l.price < ref).sort((a, b) => b.price - a.price).slice(0, floors),
    resistances: levels.filter(l => l.price > ref).sort((a, b) => a.price - b.price).slice(0, ceilings),
  };
}
