// End-to-end check of the weekly autopilot against a running server, with a brand-new account.
//   node scripts/e2e-autopilot.mjs [base url]
const base = process.argv[2] || "http://localhost:3200";
let cookie = "";
let failures = 0;
const ok = (cond, label, extra = "") => { console.log(`${cond ? "PASS" : "FAIL"}  ${label}${extra ? "  → " + extra : ""}`); if (!cond) failures++; };

async function call(url, body, method) {
  const r = await fetch(base + url, { method: method ?? (body ? "POST" : "GET"), headers: { cookie, origin: base, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  return { status: r.status, body: await r.json().catch(() => null) };
}
const pip = async (message, context = { path: "/home" }) => (await call("/api/pip", { message, context })).body;

const email = `autopilot-${Date.now()}@presence.test`;
ok((await call("/api/auth/sign-up/email", { email, password: "autopilot-test-pass-1", name: "Asha Rao" })).status === 200, "sign up a new account");
await call("/api/plan", { plan: "pro" });

let r = await call("/api/autopilot", { action: "on" });
ok(r.status === 400 && /brand profile/.test(r.body.error), "won't run on an empty Brand Brain", r.body?.error);

await call("/api/brain", {
  role: "Founder", company: "Loopwork", audience: "first-time founders", cadence: 3, onboarded: true,
  pillars: ["hiring", "cold email", "remote teams"], opinions: ["Meetings are a tax on makers"],
  wins: ["We hired our first 10 people without a recruiter"], story: "I started Loopwork after two failed products.",
}, "PUT");

r = await call("/api/autopilot", { action: "on" });
const made = r.body?.made ?? [];
ok(r.status === 200 && r.body.autopilot.on, "turn autopilot on", r.body?.note);
const days = new Set(made.map((m) => new Date(m.at).toDateString()));
ok(days.size === made.length, "one post per day", made.map((m) => `${new Date(m.at).toDateString()} ${m.kind}`).join(" | "));
ok(made.every((m) => new Date(m.at) > new Date()), "all in the future");
ok(made.length <= 3, "never more than the cadence", `${made.length} drafted`);

let s = (await call("/api/autopilot")).body;
ok(s.pending.length === made.length, "they wait for approval (not scheduled)", `${s.pending.length} pending`);
const drafts = (await call("/api/drafts")).body?.drafts ?? [];
ok(made.every((m) => drafts.find((d) => d.id === m.id)?.status === "draft"), "status stays draft until approved");

r = await call("/api/autopilot", { action: "on" });
ok((r.body.made ?? []).length === 0, "turning it on again doesn't draft twice");
r = await call("/api/autopilot", { action: "draft" });
ok((r.body.made ?? []).length === 0, "asking again doesn't overfill the week", r.body.note);

if (made.length) {
  r = await pip("approve the week");
  ok(r.intent === "autopilot" && /Approved \d/.test(r.reply), "Pip: approve the week", r.reply);
  s = (await call("/api/autopilot")).body;
  ok(s.pending.length === 0, "nothing left pending");
  const after = (await call("/api/drafts")).body?.drafts ?? [];
  ok(made.every((m) => after.find((d) => d.id === m.id)?.status === "scheduled"), "approved drafts are scheduled");
} else {
  console.log("(no free days left this week: skipped the approve checks)");
}

r = await pip("turn off autopilot");
ok(r.intent === "autopilot" && (await call("/api/autopilot")).body.autopilot.on === false, "Pip: turn off autopilot", r.reply);
r = await pip("draft my week");
ok(r.intent === "autopilot", "Pip: draft my week", r.reply);

console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
