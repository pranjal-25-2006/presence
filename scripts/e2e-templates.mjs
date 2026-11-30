// Renders edit templates end to end against a running dev server and checks the outputs.
//   node scripts/e2e-templates.mjs <dir with take.mp4, clipA/B/C.mp4, podcast.mp4> [base url]
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const base = process.argv[3] || "http://localhost:3100";
const acct = JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "dev-account.json"), "utf8"));
let cookie = "";
let failures = 0;
const ok = (c, label, extra = "") => { console.log(`${c ? "PASS" : "FAIL"}  ${label}${extra ? "  → " + extra : ""}`); if (!c) failures++; };

async function call(url, opts = {}) {
  const r = await fetch(base + url, { ...opts, headers: { ...(opts.headers || {}), cookie, origin: base } });
  const set = r.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  const t = await r.text();
  try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: t }; }
}
const json = (b) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });

async function upload(id, file, query = "") {
  const data = fs.readFileSync(path.join(dir, file));
  let sent = 0;
  while (sent < data.length) {
    const r = await call(`/api/projects/${id}/chunk?name=${file}&offset=${sent}${query}`, { method: "PUT", body: data.subarray(sent, sent + 4 * 1024 * 1024) });
    if (r.status !== 200) throw new Error(`upload ${file}: ${r.status} ${JSON.stringify(r.body)}`);
    sent = r.body.size;
  }
}

async function run(label, body, files, reference) {
  const t0 = Date.now();
  const { body: c } = await call("/api/projects", json(body));
  if (reference) await upload(c.id, reference, "&kind=reference");
  for (const [k, f] of files.entries()) await upload(c.id, f, `&index=${k}`);
  const s = await call(`/api/projects/${c.id}/start`, { method: "POST" });
  if (s.status !== 200) { ok(false, label, JSON.stringify(s.body)); return null; }
  for (;;) {
    await new Promise((r) => setTimeout(r, 5000));
    const { body: p } = await call(`/api/projects/${c.id}`);
    if (p.project.status === "failed") { ok(false, label, p.project.error); return null; }
    if (p.project.status === "done") {
      console.log(`      ${label}: ${p.clips.length} clip(s) in ${Math.round((Date.now() - t0) / 1000)}s: ${p.clips.map((x) => `${x.seconds}s “${x.hook}”`).join(" | ")}`);
      return p;
    }
  }
}

ok((await call("/api/auth/sign-in/email", json(acct))).status === 200, "sign in");
await call("/api/plan", json({ plan: "pro" }));

const promo = await run("Product Promo", { name: "E2E promo", template: "product-promo", formats: ["9:16", "4:5"], details: { name: "Loopwork", offer: "First hire free", points: "Hire in 7 days\nNo agency fees", cta: "Try it free", handle: "@loopwork" } }, ["clipA.mp4", "clipB.mp4", "clipC.mp4"]);
ok(promo && promo.clips.length === 1 && promo.project.template === "product-promo", "promo from 3 clips with details");
if (promo) {
  const id = promo.project.id;
  const waitFormats = async () => { for (;;) { const { body: p } = await call(`/api/projects/${id}`); const f = Object.values(p.project.formats); if (!f.some((x) => x === "running" || x === "waiting")) return p.project.formats; await new Promise((r) => setTimeout(r, 4000)); } };
  ok((await waitFormats())["4:5"] === "done", "promo also rendered in 4:5 (footage recipes in other formats)");
  const e = await call(`/api/projects/${id}/clips/1`, json({ message: "no music, change the title to Big Sale and make it faster" }));
  ok(e.status === 200, "chat edit on a footage video accepted", JSON.stringify(e.body).slice(0, 120));
  let edit;
  for (;;) { await new Promise((r) => setTimeout(r, 4000)); const { body: p } = await call(`/api/projects/${id}`); edit = p.edits["clip_01.mp4"]; if (edit && edit.state !== "running") break; }
  ok(edit.state === "done" && edit.replies.length === 3 && /Big Sale/.test(edit.replies.join(" ")), "footage edit: music, title and pace changed", edit.replies.join(" / "));
  ok((await waitFormats())["4:5"] === "done", "4:5 re-rendered after the edit");
}

const pod = await run("Podcast → Clips", { name: "E2E podcast", template: "podcast-clips", formats: ["9:16"], brief: "3 clips under 45 seconds" }, ["podcast.mp4"]);
ok(pod && pod.clips.length >= 2 && pod.clips.every((x) => x.seconds <= 47), "podcast cut into short clips");

const ref = await run("Copy a Reference", { name: "E2E reference", template: "copy-reference", formats: ["9:16"] }, ["take.mp4"], "clipB.mp4");
ok(ref && ref.project.referenceFile, "reference reel uploaded and used");

console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
