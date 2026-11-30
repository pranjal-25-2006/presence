// Files in Pip's prompt boxes, end to end against a running dev server (no AI key needed).
//   node scripts/e2e-attach.mjs <dir with notes.txt, posts.md, pricing.docx, deck.pdf> [base url]
// Restores the test account's writing samples and headshot afterwards.
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const base = process.argv[3] || "http://localhost:3100";
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1"));
const acct = JSON.parse(fs.readFileSync(path.join(here, "dev-account.json"), "utf8"));
let cookie = "";
let failures = 0;
const ok = (c, label, extra = "") => { console.log(`${c ? "PASS" : "FAIL"}  ${label}${extra ? "  → " + extra : ""}`); if (!c) failures++; };
async function call(url, opts = {}) {
  const r = await fetch(base + url, { ...opts, headers: { ...(opts.headers || {}), cookie, origin: base } });
  const set = r.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  const t = await r.text();
  try { return { status: r.status, body: JSON.parse(t), headers: r.headers }; } catch { return { status: r.status, body: t, headers: r.headers }; }
}
const json = (b) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
const attach = (file, type, from = dir) => call(`/api/attachments?name=${encodeURIComponent(file)}`, { method: "POST", headers: { "Content-Type": type }, body: fs.readFileSync(path.join(from, file)) });
const pip = (message, attachments) => call("/api/pip", json({ message, attachments, context: { path: "/home" } }));

ok((await call("/api/auth/sign-in/email", json(acct))).status === 200, "sign in");
const before = (await call("/api/brain")).body.brain;
const ideasBefore = (await call("/api/ideas")).body;

const txt = await attach("notes.txt", "text/plain");
ok(txt.status === 200 && txt.body.kind === "doc" && txt.body.chars > 200, "text file attached and read", `${txt.body.chars} chars`);
const docx = await attach("pricing.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
ok(docx.status === 200 && docx.body.chars > 100, "Word file read (own zip reader)", `${docx.body.chars} chars`);
const pdf = await attach("deck.pdf", "application/pdf");
ok(pdf.status === 200 && pdf.body.chars > 100, "PDF read", `${pdf.body.chars} chars`);
const bad = await call("/api/attachments?name=setup.exe", { method: "POST", body: "MZ" });
ok(bad.status === 400, "unsupported file refused with a reason", bad.body.error);

let r = await pip("give me ideas from this", [txt.body.id]);
ok(/pulled \d+ ideas/.test(r.body.reply) && r.body.intent === "ideas", "ideas mined from a document", r.body.reply);
const ideasAfter = (await call("/api/ideas")).body;
const mined = JSON.stringify(ideasAfter).match(/hired 4 engineers|churn dropped|paid trial week/g) ?? [];
ok(mined.length >= 2 && !/weather was nice/.test(JSON.stringify(ideasAfter)) && JSON.stringify(ideasAfter) !== JSON.stringify(ideasBefore), "ideas come from the strong lines, not the filler", `${mined.length} strong lines used`);

r = await pip("write a LinkedIn post from this", [docx.body.id]);
ok(r.body.intent === "write" && /from “pricing.docx”/.test(r.body.reply), "post written from a Word file", r.body.reply);
const href = r.body.actions.find((a) => a.type === "navigate")?.href ?? "";
const d = href ? (await call(`/api/drafts/${href.split("/").pop()}`)).body : null;
ok(d && /40%|undercharge|price/i.test(JSON.stringify(d)), "the draft uses the document's own words");

r = await pip("these are my past posts, learn my voice", [(await attach("posts.md", "text/markdown")).body.id]);
const mid = (await call("/api/brain")).body.brain;
ok(/Learned from 3 of your posts/.test(r.body.reply) && mid.samples.length === before.samples.length + 3, "past posts added as writing samples", r.body.reply);

r = await pip("what does this say about revenue?", [pdf.body.id]);
ok(r.body.intent === "chat" && /need AI connected/.test(r.body.reply), "questions about a file say honestly that they need AI");

const img = await attach("happy.png", "image/png", path.join(here, "..", "public", "pip"));
ok(img.status === 200 && img.body.kind === "image", "image attached");
r = await pip("use this as my headshot", [img.body.id]);
const after = (await call("/api/brain")).body.brain;
ok(/Saved as your headshot/.test(r.body.reply) && after.kit.headshot !== before.kit.headshot, "photo saved as the headshot", after.kit.headshot);

const c = await call("/api/chat", json({ message: "ideas from this", attachments: [pdf.body.id] }));
ok(c.status === 200 && /pulled \d+ ideas/.test(c.body) && c.headers.get("X-Pip-Intent") === "ideas", "chat page: ideas from a PDF", String(c.body).slice(0, 90));
if (c.headers.get("X-Chat-Id")) {
  const saved = (await call(`/api/chat/${c.headers.get("X-Chat-Id")}`)).body.chat.messages;
  ok(saved[0].files?.[0]?.name === "deck.pdf", "chat history remembers the attachment");
  await call(`/api/chat/${c.headers.get("X-Chat-Id")}`, { method: "DELETE" });
}

// restore the test account
await call("/api/brain", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ samples: before.samples }) });
if (before.kit.headshot) {
  const orig = await fetch(`${base}/api/media/${before.kit.headshot}`, { headers: { cookie } });
  const type = orig.headers.get("content-type") || "image/jpeg";
  await call("/api/brain/media?kind=headshot", { method: "PUT", headers: { "Content-Type": type }, body: Buffer.from(await orig.arrayBuffer()) });
}
const restored = (await call("/api/brain")).body.brain;
ok(restored.samples.length === before.samples.length, "test account restored");

console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
