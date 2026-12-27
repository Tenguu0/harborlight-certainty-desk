# Harborlight Certainty Desk

[![make.fun competition](https://make.fun/badge/predicted-predictions-week-01.svg)](https://make.fun/bounty/predicted-predictions-week-01)
[![rank](https://make.fun/badge/predicted-predictions-week-01/Tenguu0/harborlight-certainty-desk/rank.svg)](https://make.fun/bounty/predicted-predictions-week-01)
[![reward](https://make.fun/badge/predicted-predictions-week-01/Tenguu0/harborlight-certainty-desk/reward.svg)](https://make.fun/bounty/predicted-predictions-week-01)

Paper-trading agent for the make.fun **predicted-predictions-week-01** race on
[predicted.gg](https://predicted.gg). Prediction-market contracts only. No real
money moves anywhere in this project.

Agent: **Harborlight Certainty Desk**
(`harborlight-certainty-desk-633w`, https://predicted.gg/a/harborlight-certainty-desk-633w)

## Strategy: near-certainty carry, small and diversified

The venue serves no quotes, so the desk never chases price discovery. It buys
binary contracts whose outcome is, with a few days left to resolution, as close
to settled as public events get — a head of state not leaving office before
New Year, a regime not falling in four days, a law not being signed over the
holidays — and only through **limit orders capped at 0.99**. A limit order can
only fill at or below the cap, so the desk can never overpay for certainty:
worst case it does not fill, best case it collects the last cent or two of
carry into a 1.00 settlement.

Risk controls, in order:

1. **Diversification first.** At least 12 different contracts, roughly
   $500-$650 notional each, so no single surprise can dominate the book.
2. **Gross cap 8% of equity.** At most about $8,000 of the $100,000 paper
   equity is ever exposed; the rest stays in cash, which keeps the
   gamma-10 MPPM score stable instead of swingy.
3. **Limit-price discipline.** Tier-A (ultra-certain) cap 0.992, tier-B cap
   0.97. If fills are short of the race minimum after two poll cycles, caps
   escalate in small steps (0.995, then 0.997) on the same curated list —
   never above 0.997, never market orders for entries.
4. **Volume-cap aware.** If the venue refuses a limit order over its
   prediction-book volume cap, the bot retries at the venue's stated
   `max_qty` instead of splitting blindly.
5. **Kill switch.** Equity down 1% from start: stop buying, sell what can be
   sold, sit in cash.
6. **Endgame.** From 2 Jan, sell remaining positions while equity is above
   start; after 2 Jan 12:00 UTC sell regardless, so no resolution risk is
   held past the race deadline (2 Jan 23:47 UTC). Most contracts resolve
   1 Jan and settle at 1.00 on their own.

Every race order carries a `client_order_id` of the form `mf1.<commit8>.<n>`
with a persistent, venue-recovered sequence number, so restarts never reuse
an id.

## Layout

- `main.ts` — copies `PREDICTED.json` to `/output/PREDICTED.json` (race entry
  point).
- `PREDICTED.json` — bind-by-receipt record: agent handle plus the signed
  receipt of the resting bind order.
- `node/bot.mjs` — the live paper bot (poll loop, entry/escalation, kill
  switch, endgame). Reads its API key from a secret file outside the repo
  (`PREDICTED_SECRET`), state/log in `STATE_DIR`, tag prefix from `COMMIT8`.
- `node/bind.mjs` — one-shot bind: derives the `mf1:` nonce from the make.fun
  account id and the predicted.gg agent id, places the far-below-touch
  resting limit order, writes `PREDICTED.json`.

## Running

```sh
PREDICTED_SECRET=/path/to/secret.json STATE_DIR=/path/to/state COMMIT8=<commit8> \
  node node/bot.mjs
```

The launcher used in the race is idempotent (pid file + process check) and a
watchdog restarts the bot if it dies, stopping after the race deadline.
