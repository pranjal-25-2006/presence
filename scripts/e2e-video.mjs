// End-to-end check of the video flow against a running dev server:
// sign in -> create project -> chunked upload (with a simulated out-of-order chunk) -> start -> poll -> formats.
//   node scripts/e2e-video.mjs <video file> [base url]
import fs from "node:fs";
import path from "node:path";

const file = process.argv[2];
const base = process.argv[3] || "http://localhost:3100";
const brief = process.argv[4] || "";
const acct = JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "dev-account.json"), "utf8"));
let cookie = "";

async function call(url, opts = {}) {
  const r = await fetch(base + url, { ...opts, headers: { ...(opts.headers || {}), cookie, origin: base } });
  const set = r.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  return { status: r.status, body };
}

const t0 = Date.now();
const login = await call("/api/auth/sign-in/email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: acct.email, password: acct.password }) });
console.log("sign in", login.status);
await call("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: "pro" }) });
const created = await call("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: brief ? "E2E brief: " + brief.slice(0, 40) : "E2E talking head", formats: brief ? ["9:16"] : ["4:5", "9:16", "1:1"], editType: "talking_pro", brief }) });
console.log("create", created.status, created.body);
const id = created.body.id;

const data = fs.readFileSync(file);
const CHUNK = 2 * 1024 * 1024;
// out-of-order chunk must be refused with the server's size
const bad = await call(`/api/projects/${id}/chunk?name=take.mp4&offset=12345`, { method: "PUT", body: data.subarray(0, 10) });
console.log("out-of-order chunk", bad.status, bad.body);
let sent = 0;
while (sent < data.length) {
  const r = await call(`/api/projects/${id}/chunk?name=take.mp4&offset=${sent}`, { method: "PUT", body: data.subarray(sent, sent + CHUNK) });
  if (r.status !== 200) throw new Error(`chunk failed ${r.status} ${JSON.stringify(r.body)}`);
  sent = r.body.size;
}
const resume = await call(`/api/projects/${id}/chunk?name=take.mp4`);
console.log("uploaded", sent, "server says", resume.body.size, "match:", resume.body.size === data.length);
console.log("start", (await call(`/api/projects/${id}/start`, { method: "POST" })).status);

let last = "";
for (;;) {
  await new Promise((r) => setTimeout(r, 4000));
  const { body } = await call(`/api/projects/${id}`);
  const line = `${body.project.status} | ${body.live?.stage ?? body.project.stage} | formats ${JSON.stringify(body.project.formats)}`;
  if (line !== last) { console.log(`${Math.round((Date.now() - t0) / 1000)}s`, line); last = line; }
  if (body.project.status === "failed") { console.log("ERROR", body.project.error); process.exit(1); }
  const fmts = Object.values(body.project.formats);
  if (body.project.status === "done" && fmts.every((s) => s === "done" || s === "failed")) {
    for (const c of body.clips) console.log("clip", c.file, c.seconds + "s", "hook:", c.hook);
    for (const a of ["4:5", ...Object.keys(body.project.formats)]) {
      const r = await fetch(`${base}/api/files/${id}/clip_01.mp4?aspect=${encodeURIComponent(a)}`, { headers: { cookie, range: "bytes=0-1" } });
      console.log("file", a, r.status, r.headers.get("content-range"));
    }
    console.log("PROJECT", id);
    break;
  }
}
