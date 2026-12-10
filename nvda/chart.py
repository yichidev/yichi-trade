"""Draws the evidence chart: daily candles, the user's trend line, support/resistance,
and a verdict box that explains WHY. Usage: python chart.py <run.json> <out.png>"""
import json
import sys
from datetime import datetime, timezone

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

GREEN, RED, AMBER, BLUE, GREY = "#00c853", "#ff1744", "#ffb300", "#2962ff", "#9e9e9e"
HEADLINE = {
    "RETEST_HELD": ("RETEST SUCCESS", GREEN), "RETEST_FAILED": ("RETEST FAILED", RED),
    "BREAKOUT": ("BREAKOUT", GREEN), "RETEST_TOUCH": ("TOUCHING THE LINE", AMBER),
    "APPROACHING": ("APPROACHING LINE", AMBER), "SUPPORT_BROKEN": ("SUPPORT BROKEN", RED),
    "NO_RETEST": ("NO RETEST", RED),
    "BUY_POINT": ("BUY POINT NOW", GREEN), "BREAKOUT_LIVE": ("BREAKING OUT NOW", GREEN),
    "RETEST_FAILING": ("RETEST FAILING NOW", RED),
    "GOLDEN_CROSS": ("GOLDEN CROSS (long-term)", GREEN), "DEATH_CROSS": ("DEATH CROSS (long-term)", RED),
    "LT_ABOVE_200": ("BACK ABOVE 200-DAY (long-term)", GREEN), "LT_BELOW_200": ("BELOW 200-DAY (long-term)", RED),
    "LT_ADD_ZONE": ("LONG-TERM ADD ZONE", GREEN),
    "STOCH_BUY": ("STOCH RSI BUY SIGNAL", GREEN), "STOCH_SELL": ("STOCH RSI SELL SIGNAL", RED),
}
K_COLOR, D_COLOR = "#2962ff", "#ff9800"  # TradingView's Stoch RSI colours
SMA50_COLOR, SMA200_COLOR = "#ab47bc", "#fdd835"
WHY = {
    "RETEST_HELD": "Low {low} came within 1% of the line ({line}) and the day closed above it at {close}.\nOld resistance acted as support = retest held.",
    "RETEST_FAILED": "After the breakout, the day closed at {close}, more than 1% below the line ({line}).\nFalse breakout: setup invalid.",
    "BREAKOUT": "Daily close {close} is {distancePct:+}% vs the line ({line}), more than 1% above it.\nNext: wait for a pullback to the line (the retest).",
    "RETEST_TOUCH": "After the breakout, price came back to {low}, within 1% of the line ({line}),\nnow just under it. Back above the line = buy point.",
    "BUY_POINT": "After the breakout, price dipped to {low} (within 1% of the line {line})\nand is back above it at {close}: the retest is holding now. The close confirms.",
    "BREAKOUT_LIVE": "Price {close} is {distancePct:+}% vs the line ({line}), more than 1% above it right now.\nThe daily close confirms the breakout.",
    "RETEST_FAILING": "After the breakout, price {close} is more than 1% under the line ({line}) right now.\nIf it closes there, the retest failed.",
    "APPROACHING": "Price {close} is {distancePct}% from the line ({line}).\nNothing confirmed until a daily close more than 1% above it.",
    "SUPPORT_BROKEN": "Daily close {close} is below the 124.50 support (Nov 20 low).\nDowntrend continuing.",
    "NO_RETEST": "15 days after the breakout, price never pulled back to the line ({line}).\nSetup expired: no low-risk entry at the line.",
    "STOCH_BUY": "Stoch RSI %K ({k}) crossed above %D ({d}) coming out of oversold (<20).\nMomentum turning up. Strongest together with a held retest.",
    "GOLDEN_CROSS": "The 50-day average ({sma50}) crossed above the 200-day ({sma200}).\nLong-term trend turning up.",
    "DEATH_CROSS": "The 50-day average ({sma50}) crossed below the 200-day ({sma200}).\nLong-term trend weakening.",
    "LT_ABOVE_200": "Daily close {close} is back above the 200-day average ({sma200}).\nLong-term investors read this as the trend repairing.",
    "LT_BELOW_200": "Daily close {close} fell below the 200-day average ({sma200}).\nLong-term trend under pressure.",
    "LT_ADD_ZONE": "Price dipped to {low}, within 2% of the 200-day average ({sma200}), and closed above it at {close}.\nA classic long-term add zone.",
    "STOCH_SELL": "Stoch RSI %K ({k}) crossed below %D ({d}) coming down from overbought (>80).\nMomentum turning down.",
}


def style(ax):
    ax.set_facecolor("#131722")
    ax.tick_params(colors="#d1d4dc")
    for s in ax.spines.values():
        s.set_color("#2a2e39")
    ax.grid(color="#2a2e39", linewidth=0.6)
    ax.yaxis.tick_right()


def draw_stoch(ax, k, d, n):
    """Lower panel like TradingView's: %K blue, %D orange, 20/80 band, crosses marked."""
    style(ax)
    xs = range(n)
    ax.axhspan(20, 80, color="#1e2a4a", alpha=0.5)
    for lvl in (20, 80):
        ax.axhline(lvl, color="#787b86", linestyle="--", linewidth=0.8)
    ax.plot(xs, k, color=K_COLOR, linewidth=1.4, label="%K")
    ax.plot(xs, d, color=D_COLOR, linewidth=1.4, label="%D")
    for i in range(1, n):
        if None in (k[i], d[i], k[i - 1], d[i - 1]):
            continue
        if k[i - 1] <= d[i - 1] and k[i] > d[i] and min(k[i - 1], d[i - 1]) < 20:
            ax.annotate("BUY", (i, k[i]), xytext=(i, -18), color=GREEN, ha="center", fontsize=8, fontweight="bold",
                        arrowprops=dict(arrowstyle="-", color=GREEN, lw=0.8))
        if k[i - 1] >= d[i - 1] and k[i] < d[i] and max(k[i - 1], d[i - 1]) > 80:
            ax.annotate("SELL", (i, k[i]), xytext=(i, 112), color=RED, ha="center", fontsize=8, fontweight="bold",
                        arrowprops=dict(arrowstyle="-", color=RED, lw=0.8))
    ax.set_ylim(-28, 122)
    ax.set_yticks([0, 20, 50, 80, 100])
    ax.text(0.01, 0.92, f"Stoch RSI 3 3 14 14 close   %K {k[-1]:.2f}   %D {d[-1]:.2f}", transform=ax.transAxes,
            color="#d1d4dc", fontsize=9, va="top")


def main(run_path, out_path):
    run = json.load(open(run_path))
    window = 75
    cfg, bars, snap, events = run["config"], run["bars"][-window:], run["snapshot"], run["events"]
    stoch = run["stoch"]
    p1, p2 = cfg["line"]["p1"], cfg["line"]["p2"]
    line_at = lambda t: p1["price"] + (p2["price"] - p1["price"]) * (t - p1["time"]) / (p2["time"] - p1["time"])

    fig, (ax, sx) = plt.subplots(2, 1, figsize=(12, 8.2), dpi=110, sharex=True, gridspec_kw={"height_ratios": [3, 1.25]})
    fig.patch.set_facecolor("#131722")
    style(ax)
    draw_stoch(sx, stoch["kSeries"][-window:], stoch["dSeries"][-window:], len(bars))

    for i, b in enumerate(bars):
        c = GREEN if b["close"] >= b["open"] else RED
        ax.vlines(i, b["low"], b["high"], color=c, linewidth=1)
        ax.bar(i, max(abs(b["close"] - b["open"]), 0.05), bottom=min(b["open"], b["close"]), color=c, width=0.65,
               alpha=0.55 if b.get("live") else 1, hatch="//" if b.get("live") else None)

    # Trend line from its first point (or left edge) to two bars past the last one.
    xs = [i for i, b in enumerate(bars) if b["time"] >= p1["time"]]
    if xs:
        x0, x1 = xs[0], len(bars) + 1
        t_of = lambda x: bars[0]["time"] + (bars[-1]["time"] - bars[0]["time"]) * x / max(len(bars) - 1, 1)
        ax.plot([x0, x1], [line_at(t_of(x0)), line_at(t_of(x1))], color=BLUE, linewidth=2, label="Your downtrend line")
    lt = run.get("longTerm", {})
    for key, color, label in (("sma50", SMA50_COLOR, "50-day avg"), ("sma200", SMA200_COLOR, "200-day avg")):
        series = (lt.get(key) or [])[-window:]
        pts = [(i, v) for i, v in enumerate(series) if v is not None]
        if pts:
            ax.plot([p[0] for p in pts], [p[1] for p in pts], color=color, linewidth=1.3, label=f"{label} {pts[-1][1]:.2f}")
    ax.axhline(cfg["support"], color=BLUE, linestyle="--", linewidth=1, label=f"Support {cfg['support']}")
    ax.axhline(cfg["resistance"], color=GREY, linestyle=":", linewidth=1, label=f"Resistance {cfg['resistance']}")

    if events:
        top = events[0]
        title, color = HEADLINE[top["type"]]
        why = WHY[top["type"]].format(**top)
        idx = next((i for i, b in enumerate(bars) if b["date"] == top["barDate"]), len(bars) - 1)
        ax.annotate("", xy=(idx, top["low"]), xytext=(idx, top["low"] - (top["high"] - top["low"]) * 2 - 2),
                    arrowprops=dict(arrowstyle="->", color=color, lw=2))
    else:
        title, color = "NO SIGNAL — WAITING", AMBER
        why = (f"Price {snap['price']} is {snap['distancePct']}% from the line ({snap['line']}).\n"
               "Breakout needs a daily close more than 1% above the line.")
    why += f"\nStoch RSI: %K {stoch['k']} / %D {stoch['d']} — {stoch['read']}."
    ax.text(0.01, 0.97, f"NVDA · {title}\n{why}", transform=ax.transAxes, va="top", ha="left", fontsize=11,
            color="white", bbox=dict(boxstyle="round,pad=0.5", facecolor="#1e222d", edgecolor=color, linewidth=2))

    step = max(len(bars) // 10, 1)
    sx.set_xticks(range(0, len(bars), step))
    sx.set_xticklabels([bars[i]["date"][5:] for i in range(0, len(bars), step)], color="#d1d4dc")
    ax.set_xlim(-1, len(bars) + 2)
    lo, hi = min(b["low"] for b in bars), max(b["high"] for b in bars)
    ax.set_ylim(min(lo, cfg["support"]) * 0.97, hi + (hi - lo) * 0.38)  # headroom keeps the verdict box off the candles
    ax.legend(loc="lower left", facecolor="#1e222d", edgecolor="#2a2e39", labelcolor="#d1d4dc", fontsize=9)
    stamp = datetime.fromtimestamp(run["now"], timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    fig.text(0.01, 0.01, f"Data: Nasdaq.com (official), previous close cross-checked with CNBC · daily candles · hatched = live bar · {stamp}",
             color="#787b86", fontsize=8)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(out_path, facecolor=fig.get_facecolor())


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("usage: python chart.py <run.json> <out.png>")
    main(sys.argv[1], sys.argv[2])
