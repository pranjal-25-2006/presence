// End-to-end check of Pip (the assistant) and the video edit plan against a running dev server.
//   node scripts/e2e-pip.mjs [base url] [video project id]
import fs from "node:fs";
import path from "node:path";

const base = process.argv[2] || "http://localhost:3100";
const project = process.argv[3];
const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1"));
const acct = JSON.parse(fs.readFileSync(path.join(dir, "dev-account.json"), "utf8"));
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

ok((await call("/api/auth/sign-in/email", { email: acct.email, password: acct.password })).status === 200, "sign in");
await call("/api/plan", { plan: "pro" });

let r = await pip("what can you do?");
ok(r.intent === "help", "help", r.reply.slice(0, 60));
r = await pip("give me ideas about hiring", { path: "/ideas" });
ok(r.intent === "ideas" && /added \d+ ideas/.test(r.reply), "ideas on a topic", r.reply);
r = await pip("write a carousel about hiring your first 10 people");
const nav = r.actions.find((a) => a.type === "navigate");
ok(r.intent === "write" && nav?.href.startsWith("/create/"), "write a carousel", r.reply);
const carId = nav?.href.split("/").pop();
const car = (await call(`/api/drafts/${carId}`)).body.draft;
ok(car.kind === "carousel" && car.data.slides.length >= 5, "carousel has slides", `${car.data.slides.length} slides`);

r = await pip("write a linkedin post about cold email beating DMs");
const liId = r.actions.find((a) => a.type === "navigate")?.href.split("/").pop();
const ctx = { path: `/create/${liId}`, draftId: liId };
r = await pip("add more line breaks", ctx);
ok(r.intent === "edit_draft" && /line/.test(r.reply), "rule edit on a draft", r.reply);
r = await pip("make it shorter and punchier", ctx);
ok(r.intent === "edit_draft" && /needs AI/.test(r.reply), "AI-only edit explains itself without a key", r.reply.slice(0, 70));
r = await pip("approve", ctx);
ok(r.intent === "approve" && (await call(`/api/drafts/${liId}`)).body.draft.status === "approved", "approve from the prompt box");
r = await pip("schedule it for tomorrow 9am", ctx);
const sch = (await call(`/api/drafts/${liId}`)).body.draft;
ok(r.intent === "schedule_draft" && sch.status === "scheduled" && new Date(sch.scheduledAt).getHours() === 9, "schedule in plain words", r.reply);

r = await pip("I also talk about remote teams", { path: "/brain" });
const brain = (await call("/api/brain")).body.brain;
ok(r.intent === "brain_add" && brain.pillars.includes("remote teams"), "remember a new topic", r.reply);
r = await pip("my hot take: meetings are a tax on makers", { path: "/brain" });
ok(r.intent === "brain_add" && (await call("/api/brain")).body.brain.opinions.some((o) => o.includes("meetings are a tax")), "remember an opinion");

r = await pip("open calendar");
ok(r.intent === "navigate" && r.actions[0]?.href === "/calendar", "navigate");
r = await pip("record a reel about hiring, energetic and under 40 seconds");
ok(r.intent === "video_new" && r.actions[0]?.href.startsWith("/studio?template=hook-short&brief="), "start a video: picks the right template", r.actions[0]?.href);
r = await pip("edit my podcast into clips");
ok(r.actions[0]?.href.includes("template=podcast-clips"), "podcast request picks Podcast → Clips", r.actions[0]?.href);
r = await pip("make a promo video for our new product");
ok(r.actions[0]?.href.includes("template=product-promo"), "promo request picks Product Promo", r.actions[0]?.href);
r = await pip("how should I structure a founder story video?");
ok(r.intent === "chat", "questions go to the conversation", r.reply.slice(0, 60));
r = await pip("calm and professional for linkedin", { path: "/studio" });
ok(r.actions[0]?.type === "brief", "brief handed to the Studio");

// the video edit plan
const vp = (await call("/api/video-plan", { brief: "energetic reel, karaoke captions, under 40 seconds, no emojis, hook: Hire slow" })).body;
ok(vp.plan.captionStyle === "karaoke" && vp.plan.pace === "tight" && vp.plan.targetSeconds === 40 && vp.plan.emojis === false && vp.plan.hook === "Hire slow", "brief → edit plan", vp.lines.join(" | "));
const vp2 = (await call("/api/video-plan", { brief: "calm and professional for LinkedIn, no music" })).body;
ok(vp2.plan.captionStyle === "boxed" && vp2.plan.music === "none" && vp2.plan.pace === "relaxed" && !vp2.plan.sfx, "professional brief", vp2.lines.join(" | "));

if (project) {
  r = await pip("faster and no music", { path: `/videos/${project}`, projectId: project, clip: 1 });
  ok(r.intent === "video_edit", "video edit from the prompt box", r.reply);
  for (let i = 0; i < 60; i++) {
    await new Promise((res) => setTimeout(res, 5000));
    const p = (await call(`/api/projects/${project}`)).body;
    const e = p.edits["clip_01.mp4"];
    if (e && e.state !== "running" && e.message === "faster and no music") { ok(e.state === "done" && e.replies.join(" ").includes("Music off"), "engine applied the edit", e.replies.join(" ")); break; }
  }
}

r = await pip("post 3 times a week", { path: "/calendar" });
ok(r.intent === "autofill", "fill the queue", r.reply);


// "how do I…": Pip shows where, on the right page
r = await pip("how do I connect Instagram?", { path: "/calendar" });
ok(r.intent === "guide" && r.actions.some((a) => a.type === "navigate" && a.href === "/calendar#accounts") && r.actions.some((a) => a.type === "highlight" && a.target === "accounts"), "guide: goes to the page and points at the control", r.reply.slice(0, 60));
r = await pip("where is the download button?", { path: "/videos/abc", projectId: "abc" });
ok(r.intent === "guide" && r.actions.some((a) => a.type === "highlight" && a.target === "download") && !r.actions.some((a) => a.type === "navigate"), "guide: uses the page you're on for vague questions");
r = await pip("how do I export the carousel PDF?", { path: "/home" });
ok(r.intent === "guide" && r.actions.some((a) => a.type === "navigate" && a.href === "/create"), "guide: asks you to open a draft first when needed", r.reply.slice(0, 60));
// Pip changes simple settings itself
const kitBefore = (await call("/api/brain", null, "GET")).body.brain.kit;
r = await pip("make my brand colour blue", { path: "/calendar" });
const kitAfter = (await call("/api/brain", null, "GET")).body.brain.kit;
ok(r.intent === "settings" && kitAfter.accent === "#3f5ef5" && /Done: accent colour blue/.test(r.reply), "settings: brand colour changed from any page", r.reply.slice(0, 60));
r = await pip("always use karaoke captions and turn off the intro card on every video", { path: "/brain" });
const kit2 = (await call("/api/brain", null, "GET")).body.brain.kit;
ok(kit2.captionStyle === "karaoke" && kit2.intro === false && r.actions.some((a) => a.type === "highlight"), "settings: video defaults, pointed at on the Brain page");
await call("/api/brain", { kit: { accent: kitBefore.accent, captionStyle: kitBefore.captionStyle, intro: kitBefore.intro } }, "PUT");
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
