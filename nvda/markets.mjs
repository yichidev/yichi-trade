// Exchange clocks: each watched symbol trades on one market with its own time zone and session.
// Daily bars are stamped with the session open, so a trend line's time axis is the same for every source.
export const MARKETS = {
  us: { tz: 'America/New_York', open: 9 * 60 + 30, close: 16 * 60, label: 'New York' },
  tw: { tz: 'Asia/Taipei', open: 9 * 60, close: 13 * 60 + 30, label: 'Taipei' },
};

const market = id => MARKETS[id] ?? (() => { throw new Error(`unknown market ${id}`); })();

// Local date, minutes after midnight and weekday of unix time t on the market's clock.
export function marketParts(id, t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: market(id).tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false })
    .formatToParts(new Date(t * 1000)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: (Number(p.hour) % 24) * 60 + Number(p.minute), weekday: !['Sat', 'Sun'].includes(p.weekday) };
}

export function marketNow(id, now) {
  const { date, minutes, weekday } = marketParts(id, now);
  const m = market(id);
  return { date, minutes, inSession: weekday && minutes >= m.open && minutes < m.close, open: m.open, close: m.close, tz: m.tz };
}

// Unix time of the session open on a calendar date (DST-safe: corrects a UTC guess by the zone's hour).
export function sessionOpenUnix(id, isoDate) {
  const [y, mo, d] = isoDate.split('-').map(Number);
  const m = market(id);
  const guess = Date.UTC(y, mo - 1, d, Math.floor(m.open / 60), m.open % 60) / 1000;
  const localMinutes = marketParts(id, guess).minutes;
  return guess + (m.open - localMinutes) * 60;
}

export function isBarClosed(id, bar, now) {
  const b = marketParts(id, bar.time), n = marketParts(id, now);
  return b.date < n.date || (b.date === n.date && n.minutes >= market(id).close);
}
