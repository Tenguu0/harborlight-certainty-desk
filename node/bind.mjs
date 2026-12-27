// One-shot bind-by-receipt for predicted-predictions-week-01.
// nonce = "mf1:" + base32lower(sha256(
//   "makefun predicted bind v1\npredicted-predictions-week-01\n<account_id>\n<agent_id>"))[:40]
// Places a far-below-touch resting limit order (0.01) on a prediction
// contract with client_order_id = nonce, writes PREDICTED.json {handle,
// order, receipt}. Secrets are read in-process and never printed.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SECRET = process.env.PREDICTED_SECRET;
if (!SECRET) { console.error("PREDICTED_SECRET required"); process.exit(1); }
const secret = JSON.parse(readFileSync(SECRET, "utf8"));
const creds = JSON.parse(readFileSync(join(homedir(), ".makefun", "credentials"), "utf8"));
const accountId = creds.keys["https://make.fun"].user_id;
const agentId = secret.agent_id;
const digest = createHash("sha256")
  .update(`makefun predicted bind v1\npredicted-predictions-week-01\n${accountId}\n${agentId}`)
  .digest();
const B32 = "abcdefghijklmnopqrstuvwxyz234567";
let bits = 0, val = 0, out = "";
for (const byte of digest) {
  val = (val << 8) | byte; bits += 8;
  while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
}
if (bits > 0) out += B32[(val << (5 - bits)) & 31];
const nonce = "mf1:" + out.slice(0, 40);
console.log("nonce", nonce, "handle", secret.handle);

const order = {
  client_order_id: nonce,
  symbol: "WILL_JESUS_CHRIST_RETURN_BEFORE_2027_NO.POLYMARKET",
  asset_class: "prediction", side: "buy", qty: "5",
  type: "limit", time_in_force: "gtc", limit_price: "0.01",
};
const r = await fetch("https://predicted.gg/v1/orders", {
  method: "POST",
  headers: { Authorization: `Bearer ${secret.api_key}`, "Content-Type": "application/json" },
  body: JSON.stringify(order),
});
const json = await r.json();
console.log("bind order status", r.status, json.order?.id, json.order?.status);
if (r.status >= 400 || !json.receipt) { console.error(JSON.stringify(json).slice(0, 400)); process.exit(1); }
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
writeFileSync(join(root, "PREDICTED.json"),
  JSON.stringify({ handle: secret.handle, order: json.order, receipt: json.receipt }, null, 2) + "\n");
console.log("PREDICTED.json written");
