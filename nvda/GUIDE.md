# 📘 NVDA monitor — basics

## 1. The buy idea in one line
A downtrend line is a sloping **ceiling** over a falling price. Buy when price breaks **through** the ceiling, comes back down, and **lands on it like a floor**.
- 🚀 BREAKING OUT NOW: price is more than 1% above the line (live)
- 🚀 BREAKOUT: the daily close confirms it
- 🎯 BUY POINT NOW: price dips back to the line and holds above it (live)
- ✅ RETEST SUCCESS: the close confirms it · ❌ RETEST FAILED/FAILING: back under the line, no buy
- 📊 DAILY CLOSE: sent after every trading day, even with no signal

## 2. How strong is a buy?
- 💪 STRONG: retest held **and** Stoch RSI rising (blue above orange)
- WEAKER: retest held, but momentum is falling
- BOUNCE ONLY: Stoch RSI buy while price is still under the line. Weak: in the Oct–Nov drop it gave 7 buys while the price kept falling
- SUPPORTING: Stoch RSI buy after a breakout
The **buy point comes from price**. The blue/orange cross only confirms it.

## 3. How pros draw a trend line
- Use the daily chart for swing timing, weekly or monthly for long-term
- Connect the falling **tops**. 2 touches make a line, a 3rd touch confirms it
- No candle may cut through the line. Be consistent: wicks or bodies, not a mix
- Steep lines break easily: a break may only mean "falling slower"
- Typical lengths: short 3 weeks–3 months (ours) · medium 3–12 months · long 1+ years

## 4. Chart colours (picture 1)
- Green/red candle: day closed up/down · striped: today, still live
- Solid blue: your downtrend line · dashed blue: support 124.50 · grey dotted: resistance 164.35
- Purple: 50-day average (~2½ months) · yellow: 200-day average (~1 year)
- Bottom panel, Stoch RSI: blue %K = fast momentum, orange %D = slow. Below 20 oversold, above 80 overbought
Picture 2 is Finviz's chart, an independent check of the same data.

## 5. 50-day vs 200-day (long-term context, no alerts)
- 50-day crosses **above** the 200-day = 🌟 golden cross: recent prices are higher than the year's normal, so the long-term trend is turning up. It's slow: it comes weeks after the bottom
- 50-day crosses **below** = ☠️ death cross: long-term trend weakening (NVDA had one in late Nov 2026)
- Price above both = healthy · below both = weak, and adding then means buying into weakness

## 6. Run it yourself
GitHub → yichidev/yichi-trade → Actions → **NVDA monitor** → Run workflow:
- `status`: the real current state now · `test-alert`: a simulated alert · `guide`: rewrites this canvas from nvda/GUIDE.md
Runs on GitHub every 15 min on US trading days (about 15:30–22:00 Berlin time). It doesn't need your Mac or Claude.

*Technical analysis, not financial advice.*
