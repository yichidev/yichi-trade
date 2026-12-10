# yichi-trade

Personal trading monitors, run by GitHub Actions in plain code (no AI per run).

## nvda/ — NVDA downtrend-line retest monitor
Every 15 min in the US session `.github/workflows/nvda-monitor.yml` checks NVDA and posts to Slack
#money-money-money (personal workspace) through a bot: each new signal once, and one message after every close.

**Run it yourself:** GitHub → Actions → *NVDA monitor* → *Run workflow*, or
`gh workflow run nvda-monitor.yml -f mode=status` (`status` = current state now, `test-alert` = simulated signal).

- `config.json` — the trend line (two points from my TradingView chart), support, resistance, thresholds
- `fetch.mjs` — free data: Nasdaq (verdict data), CNBC (cross-check + today's bar), Finviz chart, Google News headlines
- `evaluate.mjs` — retest rules; `replay()` re-derives the state from all bars, so runs need no memory
- `GUIDE.md` + `canvas.sh` — the basics guide, written into the channel canvas by the `guide` run
- `stochrsi.mjs` — Stoch RSI 3/3/14/14 (matches TradingView) and the buy-setup grade
- `longterm.mjs` — 50/200-day averages, shown on the chart and in messages (no alerts)
- `alert.mjs` — which messages to send and their text
- `chart.py` — evidence chart; `notify.sh` — posts via the Slack bot
- `run.mjs` — one run: `node nvda/run.mjs /tmp/nvda-run status`; fetches news/Finviz only when a message is due, then `python3 nvda/chart.py /tmp/nvda-run/run.json out.png` draws the chart
- Tests: `node --test nvda/*.test.mjs`
- Secrets/vars: `SLACK_BOT_TOKEN` (secret), `SLACK_CHANNEL` (variable). State: the `nvda-data` branch.

Signals are from my own trend-line rules, not financial advice.
