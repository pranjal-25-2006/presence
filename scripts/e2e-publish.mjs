// End-to-end check of auto-posting against a running dev server pointed at scripts/fake-zernio.mjs.
//   node scripts/e2e-publish.mjs [base url] [video project id]
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const base = process.argv[2] || "http://localhost:3100";
const videoProject = process.argv[3];
const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1"));
const acct = JSON.parse(fs.readFileSync(path.join(dir, "dev-account.json"), "utf8"));
let cookie = "";
let failures = 0;
const ok = (cond, label, extra = "") => { console.log(`${cond ? "PASS" : "FAIL"}  ${label}${extra ? "  " + extra : ""}`); if (!cond) failures++; };

async function call(url, body, method) {
  const r = await fetch(base + url, {
    method: method ?? (body ? "POST" : "GET"),
    headers: { cookie, origin: base, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = r.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  return { status: r.status, body: await r.json().catch(() => null) };
}
const patch = (id, body) => call(`/api/drafts/${id}`, body, "PATCH");

ok((await call("/api/auth/sign-in/email", { email: acct.email, password: acct.password })).status === 200, "sign in");

// free plan can connect but not post
await call("/api/plan", { plan: "free" });
let social = (await call("/api/social")).body;
ok(social.enabled === true && social.canAutoPost === false, "free plan: posting service on, auto-post off");
await call("/api/plan", { plan: "pro" });

for (const p of ["linkedin", "instagram", "twitter", "youtube"]) {
  const r = await call("/api/social/connect", { platform: p });
  ok(r.status === 200 && r.body.url.includes(`/brain?connected=${p}`), `connect ${p} returns a link`);
}
const sync = await call("/api/social/sync", {});
const accounts = sync.body.accounts.filter((a) => a.active);
ok(accounts.length >= 4, "accounts synced", accounts.map((a) => a.platform).join(","));
const byP = Object.fromEntries(accounts.map((a) => [a.platform, a.id]));

// 1. LinkedIn text post: brackets block posting, then it posts
const li = (await call("/api/drafts", { kind: "linkedin", idea: { title: "Hiring scorecards", hook: "Every role starts with a one-page scorecard.", type: "lesson", pillar: "Hiring" } })).body.id;
let r = await call(`/api/drafts/${li}/publish`, {});
ok(r.status === 400 && /brackets/.test(r.body.error), "unfilled [brackets] are refused", r.body.error);
await patch(li, { body: "Every role starts with a one-page scorecard.\n\nIt takes an hour. It saves months.", targets: [byP.linkedin, byP.instagram] });
r = await call(`/api/drafts/${li}/publish`, {});
ok(r.status === 400 && /Instagram needs an image/.test(r.body.error), "text post to Instagram is refused", r.body.error);
await patch(li, { targets: [byP.linkedin] });
r = await call(`/api/drafts/${li}/publish`, {});
ok(r.status === 200 && r.body.publish.status === "published" && r.body.publish.results[0].url, "LinkedIn post published", r.body.publish?.results?.[0]?.url);
const liDraft = (await call(`/api/drafts/${li}`)).body.draft;
ok(liDraft.status === "posted", "draft marked posted");

// 2. Carousel: PDF to LinkedIn, PNGs to Instagram
const car = (await call("/api/drafts", { kind: "carousel", idea: { title: "Hire slow", hook: "Hire slow", type: "list", pillar: "Hiring" } })).body.id;
const slides = [
  { layout: "cover", kicker: "HIRING", title: "Hire **slow**", body: "Swipe" },
  { layout: "tip", kicker: "01", title: "Write the scorecard first", body: "One page. What good looks like in 90 days." },
  { layout: "cta", kicker: "", title: "Follow for more", body: "Asha Rao" },
];
await patch(car, { slides, body: "Three slides on hiring slowly.", targets: [byP.linkedin, byP.instagram] });
r = await call(`/api/drafts/${car}/publish`, {});
ok(r.status === 200 && r.body.publish.results.length === 2, "carousel published to LinkedIn + Instagram", r.body.error ?? "");

// 3. X thread
const th = (await call("/api/drafts", { kind: "thread", idea: { title: "Cold email", hook: "Cold email still works.", type: "howto", pillar: "Sales" } })).body.id;
await patch(th, { body: "Cold email still works.\n---\nShort. Specific. One ask.\n---\nWe booked our first 20 customers this way.", targets: [byP.twitter] });
r = await call(`/api/drafts/${th}/publish`, {});
ok(r.status === 200 && r.body.publish.status === "published", "X thread published");

// 4. Quote card image to Instagram
const q = (await call("/api/drafts", { kind: "quote", quote: { text: "Focus is the cheapest growth hack I know." } })).body.id;
await patch(q, { targets: [byP.instagram] });
r = await call(`/api/drafts/${q}/publish`, {});
ok(r.status === 200 && r.body.publish.status === "published", "quote card published to Instagram", r.body.error ?? "");

// 5. Video script -> edited video, each platform in its own shape
if (videoProject) {
  const s = (await call("/api/drafts", { kind: "script", projectId: videoProject, idea: { title: "Same question for you", hook: "Same question for you", type: "story", pillar: "Founder habits" } })).body.id;
  await patch(s, { body: "Same question for you.\n\nWhat would you do with your first ten thousand?", targets: [byP.instagram, byP.youtube, byP.linkedin] });
  r = await call(`/api/drafts/${s}/publish`, {});
  ok(r.status === 200 && r.body.publish.results.length === 3, "video published to Instagram, YouTube, LinkedIn", r.body.error ?? "");
}

// 5b. A clip from the video editor as its own post: that clip's file, its caption
if (videoProject) {
  const clipN = Number(process.argv[4] || 1);
  const vp = await call(`/api/projects/${videoProject}/clips/${clipN}/post`, {});
  ok(vp.status === 200 && vp.body.id, "clip made into a video post", vp.body?.error ?? "");
  const vd = (await call(`/api/drafts/${vp.body.id}`)).body.draft;
  ok(vd.kind === "video" && vd.data.clip === clipN && vd.body.length > 20, "video post has the clip and a caption from what you say", JSON.stringify(vd.body.slice(0, 80)));
  await patch(vp.body.id, { targets: [byP.instagram, byP.youtube, byP.linkedin] });
  r = await call(`/api/drafts/${vp.body.id}/publish`, {});
  ok(r.status === 200 && r.body.publish.results.length === 3, "video post published to Instagram, YouTube, LinkedIn", r.body.error ?? "");
  const fz = await (await fetch((process.env.ZERNIO_BASE_URL || "http://localhost:3199/api/v1").replace(/\/api\/v1$/, "") + "/__uploads")).json();
  const want = fs.statSync(path.join(dir, "..", "storage", "projects", videoProject, "out", `clip_${String(clipN).padStart(2, "0")}.mp4`)).size;
  ok(Object.values(fz.uploads).includes(want), `the uploaded video is clip ${clipN} (${want} bytes)`);
  ok(fz.lastPost?.content === vd.body.trim(), "the caption is the draft's text", JSON.stringify(fz.lastPost?.content?.slice(0, 60)));
}

// 6. Auto-post: schedule in the past with autoPost on; the background loop publishes it within a minute
const auto = (await call("/api/drafts", { kind: "x", idea: { title: "Auto", hook: "Bootstrapping is a constraint that forces focus.", type: "contrarian", pillar: "Bootstrapping" } })).body.id;
await patch(auto, { body: "Bootstrapping is a constraint that forces focus.", targets: [byP.twitter], autoPost: true, scheduledAt: new Date(Date.now() - 60_000).toISOString() });
let autoState;
for (let i = 0; i < 30; i++) {
  await new Promise((res) => setTimeout(res, 5000));
  autoState = (await call(`/api/drafts/${auto}`)).body.draft;
  if (autoState.data.publish?.status === "published") break;
}
ok(autoState?.data.publish?.status === "published" && autoState.status === "posted", "scheduled draft auto-posted by the background loop");

// 7. Analytics sync
r = await call(`/api/drafts/${car}/publish`, { action: "analytics" });
ok(r.status === 200 && r.body.metrics?.likes > 0 && r.body.metrics.source === "zernio", "analytics pulled into metrics", JSON.stringify(r.body.metrics));

// 8. Webhook signature
const secret = process.env.ZERNIO_WEBHOOK_SECRET || "whsec_local_test";
const evt = JSON.stringify({ id: `evt_${crypto.randomUUID()}`, event: "post.published", timestamp: new Date().toISOString(), post: { _id: "post_none" } });
const sig = crypto.createHmac("sha256", secret).update(evt).digest("hex");
const wh = (s) => fetch(`${base}/api/webhooks/zernio`, { method: "POST", headers: { "Content-Type": "application/json", "X-Zernio-Signature": s }, body: evt });
ok((await wh("0".repeat(64))).status === 401, "webhook with a bad signature is rejected");
ok((await wh(sig)).status === 200, "webhook with a good signature is accepted");
ok((await (await wh(sig)).json()).duplicate === true, "repeated webhook is ignored");

console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
