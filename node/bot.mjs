// Harborlight Certainty Desk — live paper bot for predicted-predictions-week-01.
// Prediction contracts only. Limit entries capped near certainty, gross <= 8%
// of equity, kill switch at -1% drawdown, endgame flatten before deadline.
// Every order id: mf1.<commit8>.<n> with persistent, venue-recovered seq.
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const SECRET = process.env.PREDICTED_SECRET;
const STATE_DIR = process.env.STATE_DIR || ".";
const COMMIT8 = process.env.COMMIT8;
const POLL_MS = Number(process.env.POLL_MS || 420000);
if (!SECRET || !COMMIT8) { console.error("PREDICTED_SECRET and COMMIT8 required"); process.exit(1); }
mkdirSync(STATE_DIR, { recursive: true });
const secret = JSON.parse(readFileSync(SECRET, "utf8"));
const KEY = secret.api_key;
const STATE_FILE = join(STATE_DIR, "state.json");
const LOG_FILE = join(STATE_DIR, "bot.log");
const START_EQUITY = 100000;
const GROSS_CAP = 0.08;          // 8% of equity max exposed
const KILL_DD = 0.01;            // -1% drawdown kill switch
const TARGET_FILLS = 12;
const ENDGAME_SELL_AFTER = Date.parse("2027-01-02T00:00:00Z");
const FLAT_AFTER = Date.parse("2027-01-02T12:00:00Z");
const STOP_AFTER = Date.parse("2027-01-03T01:00:00Z");

// Curated near-certain contracts resolving <= 2027-01-01 (race deadline
// 2027-01-02T23:47Z). Tier A: outcome effectively settled days out.
// Tier B: very likely, slightly more event risk, lower price cap.
const UNIVERSE = [
  // tier A, cap ladder 0.992 -> 0.995 -> 0.997, ~$620 notional
  { s: "WILL_JESUS_CHRIST_RETURN_BEFORE_2027_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "TRUMP_OUT_AS_PRESIDENT_BEFORE_2027_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "PUTIN_OUT_BEFORE_2027_346_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "XI_JINPING_OUT_BEFORE_2027_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "JENSEN_HUANG_ANNOUNCED_RESIGNATION_OR_REM_0557755C_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "PETE_HEGSETH_OUT_AS_SECRETARY_OF_DEFENSE_729EE4F1_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "MIGUEL_DAZ_CANEL_OUT_AS_LEADER_OF_CUBA_BY_ACF2C3B8_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "CUBAN_REGIME_FALLS_IN_2026_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "WILL_THE_IRANIAN_REGIME_FALL_BY_THE_END_OF_2026_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "WILL_THE_US_INVADE_CUBA_IN_2026_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "WILL_THE_US_INVADE_IRAN_BEFORE_2027_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "US_STRIKE_ON_CUBA_BY_DECEMBER_31_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "CLARITY_ACT_SIGNED_INTO_LAW_IN_2026_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "HOUTHIS_CAPTURE_TAIZ_CITY_BY_DECEMBER_31_NO.POLYMARKET", tier: "A", notional: 620 },
  { s: "RUSSIA_X_UKRAINE_CEASEFIRE_BY_DECEMBER_31_2026_NO.POLYMARKET", tier: "A", notional: 620 },
  // tier B, cap ladder 0.97 -> 0.985 -> 0.992, ~$520 notional
  { s: "WILL_BITCOIN_DIP_TO_35000_BY_DECEMBER_31_E4B4F639_NO.POLYMARKET", tier: "B", notional: 520 },
  { s: "WILL_BITCOIN_DIP_TO_40000_BY_DECEMBER_31_5AFB6E1A_NO.POLYMARKET", tier: "B", notional: 520 },
  { s: "WILL_VARIATIONAL_LAUNCH_A_TOKEN_BY_DECEMB_9D1915F1_NO.POLYMARKET", tier: "B", notional: 520 },
  { s: "WILL_NICOLS_MADURO_BE_THE_LEADER_OF_VENE_B71919E5_YES.POLYMARKET", tier: "B", notional: 520 },
  { s: "ISRAEL_X_IRAN_CEASEFIRE_CONTINUES_THROUG_4D0D0E11_YES.POLYMARKET", tier: "B", notional: 520 },
  { s: "US_X_IRAN_EFFECTIVE_CEASEFIRE_CONTINUES_378A9D4E_YES.POLYMARKET", tier: "B", notional: 520 },
];
const CAPS = { A: ["0.992", "0.995", "0.997"], B: ["0.97", "0.985", "0.992"] };

let state = { seq: 0, attempted: {}, killed: false, flat: false, ticks: 0 };
if (existsSync(STATE_FILE)) { try { state = { ...state, ...JSON.parse(readFileSync(STATE_FILE, "utf8")) }; } catch {} }
function save() { writeFileSync(STATE_FILE, JSON.stringify(state, null, 2)); }
function log(msg) {
  const line = `${new Date().toISOString()} ${msg}`;
  console.log(line); appendFileSync(LOG_FILE, line + "\n");
}
async function api(method, path, body) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch("https://predicted.gg" + path, {
        method,
        headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await r.text();
      let json = {}; try { json = JSON.parse(text); } catch {}
      if (r.status === 429 || r.status === 503) {
        const wait = Number(r.headers.get("retry-after") || 10);
        log(`rate limited ${r.status}, wait ${wait}s`); await sleep(wait * 1000); continue;
      }
      return { status: r.status, json };
    } catch (e) { log(`api error ${method} ${path}: ${e.message}`); await sleep(5000); }
  }
  return { status: 0, json: {} };
}
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
async function listAll(path) {
  const items = []; let cursor = null;
  for (let page = 0; page < 20; page++) {
    const { json } = await api("GET", path + (cursor ? `?cursor=${cursor}` : ""));
    items.push(...(json.items || []));
    if (!json.has_more) break;
    cursor = json.next_cursor;
  }
  return items;
}
function nextId() { state.seq += 1; save(); return `mf1.${COMMIT8}.${state.seq}`; }

async function placeOrder(order) {
  const { status, json } = await api("POST", "/v1/orders", order);
  const o = json.order || {};
  log(`order ${order.client_order_id} ${order.side} ${order.qty} ${order.symbol} @${order.limit_price || "mkt"} -> ${status} ${o.status || json.code || ""} filled=${o.filled_qty ?? "?"}${json.details?.max_qty ? " max_qty=" + json.details.max_qty : ""}`);
  return { status, json };
}

async function sellAll(positions, why) {
  for (const p of positions) {
    const qty = String(Math.abs(Number(p.qty ?? p.quantity ?? 0)));
    if (Number(qty) <= 0) continue;
    // Limit sell at 0.85: fills at the bid if the contract is near-certain,
    // never dumps below 0.85 into a panic print.
    await placeOrder({ client_order_id: nextId(), symbol: p.symbol, asset_class: "prediction",
      side: "sell", qty, type: "limit", time_in_force: "gtc", limit_price: "0.85" });
    log(`sell-all (${why}) ${p.symbol} qty=${qty}`);
  }
}

async function tick() {
  state.ticks += 1;
  const now = Date.now();
  const acct = (await api("GET", "/v1/account")).json;
  const equity = Number(acct.equity || 0);
  const positions = (await api("GET", "/v1/positions")).json.items || [];
  const orders = await listAll("/v1/orders");
  const fills = await listAll("/v1/fills");
  // Recover seq from venue so restarts never reuse an id.
  for (const o of orders) {
    const m = /^mf1\.[0-9a-f]{8}\.(\d+)$/.exec(o.client_order_id || "");
    if (m) state.seq = Math.max(state.seq, Number(m[1]));
  }
  const gross = positions.reduce((a, p) => a + Math.abs(Number(p.market_value ?? (Number(p.qty || 0) * Number(p.mark_price || 0)))), 0);
  const tagged = orders.filter((o) => (o.client_order_id || "").startsWith(`mf1.${COMMIT8}.`)).length;
  log(`tick ${state.ticks} equity=${equity.toFixed(2)} pnl=${(equity - START_EQUITY).toFixed(2)} gross=${gross.toFixed(2)} positions=${positions.length} orders=${orders.length} tagged=${tagged} fills=${fills.length} killed=${state.killed}`);
  save();

  if (now > STOP_AFTER) { log("past stop time, exiting"); process.exit(0); }

  // Kill switch: -1% drawdown -> flatten, no more entries.
  if (!state.killed && equity > 0 && equity < START_EQUITY * (1 - KILL_DD)) {
    state.killed = true; save();
    log(`KILL SWITCH equity ${equity} < ${START_EQUITY * (1 - KILL_DD)}`);
    await sellAll(positions, "kill");
    return;
  }
  // Endgame: sell if ahead from 2 Jan; sell regardless after 2 Jan 12:00Z.
  if (positions.length && ((now >= ENDGAME_SELL_AFTER && equity > START_EQUITY) || now >= FLAT_AFTER)) {
    if (!state.flat) { state.flat = true; save(); await sellAll(positions, "endgame"); }
    return;
  }
  if (state.killed || state.flat) return;
  if (now >= ENDGAME_SELL_AFTER) return; // no new risk in endgame window

  // Entry phase: one capped limit order per contract per escalation rung.
  const held = new Set(positions.map((p) => p.symbol));
  const openBuy = new Set(orders.filter((o) => o.side === "buy" && ["accepted", "open", "partially_filled"].includes(o.status)).map((o) => o.symbol));
  const rung = fills.length >= TARGET_FILLS ? 0 : state.ticks <= 2 ? 0 : state.ticks <= 4 ? 1 : 2;
  let budget = GROSS_CAP * (equity || START_EQUITY) - gross;
  // Reserve budget for resting orders so escalation cannot double the book.
  for (const o of orders) {
    if (o.side === "buy" && ["accepted", "open", "partially_filled"].includes(o.status) && o.limit_price)
      budget -= (Number(o.qty) - Number(o.filled_qty || 0)) * Number(o.limit_price);
  }
  for (const c of UNIVERSE) {
    if (budget < 300) break;
    if (held.has(c.s)) continue;
    const key = `${c.s}@${rung}`;
    if (state.attempted[key]) continue;
    if (rung === 0 && openBuy.has(c.s)) { state.attempted[key] = "resting"; continue; }
    const cap = CAPS[c.tier][rung];
    const notional = Math.min(c.notional, budget);
    let qty = Math.floor(notional / Number(cap));
    if (qty < 5) continue;
    state.attempted[key] = new Date().toISOString(); save();
    let res = await placeOrder({ client_order_id: nextId(), symbol: c.s, asset_class: "prediction",
      side: "buy", qty: String(qty), type: "limit", time_in_force: "gtc", limit_price: cap });
    // Volume cap: retry once at the venue's stated max_qty.
    const maxQty = res.json?.details?.max_qty;
    if (res.status >= 400 && maxQty && Number(maxQty) >= 5) {
      qty = Math.floor(Number(maxQty));
      res = await placeOrder({ client_order_id: nextId(), symbol: c.s, asset_class: "prediction",
        side: "buy", qty: String(qty), type: "limit", time_in_force: "gtc", limit_price: cap });
    }
    if (res.status < 400) budget -= qty * Number(cap);
    await sleep(1500);
  }
  save();
}

log(`bot start commit8=${COMMIT8} poll=${POLL_MS}ms seq=${state.seq}`);
await tick();
setInterval(() => { tick().catch((e) => log("tick error " + e.message)); }, POLL_MS);
