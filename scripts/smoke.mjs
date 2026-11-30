// Loads every page signed in and signed out and reports status codes and server errors.
//   node scripts/smoke.mjs [base url]
import fs from "node:fs";
import path from "node:path";

const base = process.argv[2] || "http://localhost:3100";
const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1"));
const acct = JSON.parse(fs.readFileSync(path.join(dir, "dev-account.json"), "utf8"));

const login = await fetch(`${base}/api/auth/sign-in/email`, {
  method: "POST", headers: { "Content-Type": "application/json", origin: base }, body: JSON.stringify({ email: acct.email, password: acct.password }),
});
const cookie = (login.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
console.log("sign in", login.status);

const drafts = await (await fetch(`${base}/api/drafts`, { headers: { cookie } })).json();
const first = drafts.drafts?.[0]?.id;
const pages = ["/", "/home", "/pip", "/onboarding", "/ideas", "/create", first && `/create/${first}`, "/studio", "/videos", "/calendar", "/analytics", "/brain", "/settings", "/privacy", "/terms", "/refunds", "/login", "/signup"].filter(Boolean);
let bad = 0;
for (const p of pages) {
  const t = Date.now();
  const r = await fetch(base + p, { headers: { cookie }, redirect: "manual" });
  const html = await r.text();
  const err = /Unhandled Runtime Error|Application error|Internal Server Error/.test(html);
  if (r.status >= 400 || err) bad++;
  console.log(String(r.status).padEnd(4), p.padEnd(48), `${Date.now() - t}ms`, err ? "ERROR IN PAGE" : "");
}
for (const p of ["/home", "/brain", "/api/drafts"]) {
  const r = await fetch(base + p, { redirect: "manual" });
  console.log("signed out", p, r.status, r.headers.get("location") ?? "");
}
process.exit(bad ? 1 : 0);
