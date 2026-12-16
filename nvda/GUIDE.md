# 📘 Trade monitor — basics

## 0. What is watched

| Symbol | What | Market hours (Berlin time) | Data |
|---|---|---|---|
| NVDA | Nvidia | ~15:30–22:00 | Nasdaq + CNBC |
| SPY | S&P 500 ETF | ~15:30–22:00 | Nasdaq + CNBC |
| TSMC 2330.TW | TSMC, Taiwan exchange (TWD) | ~02:00–06:30 | TWSE (official) + CNBC |

Each symbol has its own trend line, its own alerts and its own daily close message. Every message starts with the symbol's name.

## 1. The buy idea in one line
A downtrend line is a sloping **ceiling** over a falling price. Buy when price breaks **through** the ceiling, comes back down, and **lands on it like a floor**.

| Alert | When | Meaning |
|---|---|---|
| 🚀 BREAKING OUT NOW | live | Price is more than 1% above the line |
| 🚀 BREAKOUT | daily close | The close confirms the break |
| 🎯 BUY POINT NOW | live | Price dips back to the line and holds above it |
| ✅ RETEST SUCCESS | daily close | The close confirms the buy point |
| ❌ RETEST FAILING / FAILED | live / close | Back under the line: no buy |
| 📊 DAILY CLOSE | after every trading day | Summary, sent even with no signal |

## 2. How strong is a buy?

| Grade | What happened | What it means |
|---|---|---|
| 💪 STRONG | Retest held + Stoch RSI rising (blue above orange) | Line and momentum agree |
| WEAKER | Retest held, Stoch RSI falling | Rule fired, momentum against it |
| BOUNCE ONLY | Stoch RSI buy, price still under the line | Weak: 7 false buys in the Oct–Nov drop |
| SUPPORTING | Stoch RSI buy after a breakout | Backs up the breakout |

The **buy point comes from price**. The blue/orange cross only confirms it.

## 3. How pros draw a trend line
- Connect the falling **tops**. 2 touches make a line, a 3rd touch confirms it
- No candle may cut through the line. Be consistent: wicks or bodies, not a mix
- Steep lines break easily: a break may only mean "falling slower"

| Type | Chart | Typical length |
|---|---|---|
| Short-term (ours) | Daily | 3 weeks – 3 months |
| Medium-term | Daily or weekly | 3 – 12 months |
| Long-term | Weekly or monthly | 1+ years |

## 4. Floors and ceilings (automatic)
A **floor** (support) is a price where the stock turned up before; a **ceiling** (resistance) is where it turned down. They are found by code after every close from the last year of daily candles:

| Step | Rule |
|---|---|
| Find turning points | A low (high) that is the lowest (highest) of the 5 days on each side |
| Group them | Turning points within 1.5% are one level; each is a **touch** |
| Show | The 3 nearest floors below and 2 nearest ceilings above the last close, e.g. "719.6 (2×)" |
| Alert | ⚠️ SUPPORT BROKEN when a **daily close** is below the nearest floor, with the next floor down |
| Role swap | A broken floor becomes a ceiling by itself; an old top below the price counts as a floor |

More touches = more people watch that level. A level is a **zone**: wicks 1–2% through it are normal, only the close counts.

**Lower lows:** every new lower low means "don't hurry". Buying then is catching a falling knife: you can, but in small amounts, knowing it may go lower. Wait for a higher low + a trend-line break to add more.

## 5. Chart colours (picture 1)

| Colour | Meaning |
|---|---|
| Green / red candle | Day closed up / down |
| Striped candle | Today, still live |
| Solid blue line | Your downtrend line |
| Dashed blue lines | Floors (support), automatic; thicker = more touches |
| Grey dotted lines | Ceilings (resistance), automatic; thicker = more touches |
| Purple line | 50-day average (~2½ months) |
| Yellow line | 200-day average (~1 year) |
| Blue line, bottom panel | Stoch RSI %K: fast momentum |
| Orange line, bottom panel | Stoch RSI %D: slow momentum |
| Below 20 / above 80 | Oversold / overbought |

Picture 2 (US symbols only) is Finviz's chart, an independent check of the same data.

## 6. 50-day vs 200-day (long-term context, no alerts)

| Event | Meaning |
|---|---|
| 🌟 Golden cross: 50-day crosses above 200-day | Recent prices are higher than the year's normal: long-term trend turning up. Slow, comes weeks after the bottom |
| ☠️ Death cross: 50-day crosses below 200-day | Long-term trend weakening (NVDA had one in late Nov 2026) |
| Price above both | Healthy trend |
| Price below both | Weak trend: adding means buying into weakness |

## 7. Run it yourself
GitHub → yichidev/yichi-trade → Actions → **Trade monitor** → Run workflow, pick a symbol (or all):

| Mode | What it does |
|---|---|
| `status` | Sends the real current state now |
| `test-alert` | Sends a simulated alert |
| `guide` | Rewrites this canvas from nvda/GUIDE.md |

Runs on GitHub every 15 min during each market's hours. Outside them a symbol fetches nothing. It doesn't need your Mac or Claude.

*Technical analysis, not financial advice.*
