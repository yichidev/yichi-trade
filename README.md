# yichi-trade

Personal trading monitors, run by GitHub Actions in plain code (no AI per run).

## nvda/ — trend-line retest monitor (NVDA, SPY, TSMC 2330.TW)
Every 15 min in each symbol's market hours `.github/workflows/nvda-monitor.yml` ("Trade monitor") checks every symbol
in `nvda/symbols/` and posts to Slack #money-money-money (personal workspace) through a bot: each new signal once,
and one message per symbol after every close.

**Run it yourself:** GitHub → Actions → *Trade monitor* → *Run workflow*, or
`gh workflow run nvda-monitor.yml -f mode=status -f symbol=all` (`status` = current state now, `test-alert` = simulated signal, `guide` = channel canvas).

**Add a symbol:** a new `nvda/symbols/<id>.json` (copy one: market `us` with feed `nasdaq`, or `tw` with feed `twse`;
trend line = two highs stamped at the session open) and add `<id>` to the workflow's `symbol` choices.

- `symbols/*.json` — per symbol: market, data feed, trend line, thresholds, news query
- `levels.mjs` — automatic floors/ceilings from swing lows/highs (touch counts), recomputed every run
- `markets.mjs` — exchange clocks (New York, Taipei): sessions, bar times, closed bars
- `fetch.mjs` — free data. US: Nasdaq (verdict) + CNBC (cross-check, today's bar) + Finviz picture. Taiwan: TWSE daily table (cached) + TWSE live board + CNBC. Google News headlines
- `evaluate.mjs` — retest rules; `replay()` re-derives the state from all bars, so runs need no memory
- `stochrsi.mjs` — Stoch RSI 3/3/14/14 (matches TradingView) and the buy-setup grade
- `longterm.mjs` — 50/200-day averages, shown on the chart and in messages (no alerts)
- `alert.mjs` — which messages to send and their text
- `run.mjs` — one symbol, one run: `node nvda/run.mjs /tmp/state/spy status spy`; fetches news/Finviz only when a message is due, then `python3 nvda/chart.py /tmp/state/spy/run.json out.png` draws the chart
- `chart.py` — evidence chart; `notify.sh` — posts via the Slack bot; `GUIDE.md` + `canvas.sh` — the channel canvas
- Tests: `node --test nvda/*.test.mjs`
- Secrets/vars: `SLACK_BOT_TOKEN` (secret), `SLACK_CHANNEL`, `SLACK_CANVAS_ID` (variables). State: the `nvda-data` branch, `state/<id>/`.

Signals are from my own trend-line rules, not financial advice.
