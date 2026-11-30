// A local stand-in for the Zernio API, shaped like its public docs, to test the connector without a real key.
//   node scripts/fake-zernio.mjs [port]      then set ZERNIO_BASE_URL=http://localhost:<port>/api/v1 and any ZERNIO_API_KEY
// Every request is appended to .data/fake-zernio.log so you can inspect what Presence sent.
import http from "node:http";
import fs from "node:fs";

const port = Number(process.argv[2] || 3199);
const log = ".data/fake-zernio.log";
const profiles = new Map(); // externalId -> id
const accounts = [];        // { _id, platform, username, isActive, profileId }
const uploads = new Map();  // key -> bytes
let lastPost = null;      // the last create-post body, for tests
const posts = new Map();
let n = 0;
const id = (p) => `${p}_${(++n).toString().padStart(4, "0")}`;

const send = (res, status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
const read = (req) => new Promise((r) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => r(Buffer.concat(c))); });

http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://localhost:${port}`);
  const raw = await read(req);
  const body = raw.length && (req.headers["content-type"] || "").includes("json") ? JSON.parse(raw.toString()) : null;
  fs.appendFileSync(log, JSON.stringify({ at: new Date().toISOString(), method: req.method, path: u.pathname + u.search, idem: req.headers["idempotency-key"], body: body ?? (raw.length ? `<${raw.length} bytes>` : undefined) }) + "\n");

  if (u.pathname.startsWith("/upload/") && req.method === "PUT") { uploads.set(decodeURIComponent(u.pathname.slice(8)), raw.length); res.writeHead(200, { ETag: '"x"' }); return res.end(); }
  // test helper: what was uploaded and the last post body
  if (u.pathname === "/__uploads") return send(res, 200, { uploads: Object.fromEntries(uploads), lastPost });
  if (!u.pathname.startsWith("/api/v1/")) return send(res, 404, { error: "not found" });
  if (req.headers.authorization !== `Bearer ${process.env.FAKE_KEY || "sk_fake"}`) return send(res, 401, { error: "Invalid API key" });
  const p = u.pathname.slice(7);

  if (p === "/profiles" && req.method === "POST") {
    if (profiles.has(body.externalId)) return send(res, 409, { error: "exists", details: { existingProfileId: profiles.get(body.externalId) } });
    const pid = id("prof"); profiles.set(body.externalId, pid);
    return send(res, 201, { profile: { _id: pid, name: body.name, externalId: body.externalId } });
  }
  const connect = p.match(/^\/connect\/(\w+)$/);
  if (connect) {
    // pretend the user approved: add an account and send them straight back
    const platform = connect[1];
    accounts.push({ _id: id("acc"), platform, username: `asha_${platform}`, isActive: true, profileId: u.searchParams.get("profileId") });
    return send(res, 200, { authUrl: u.searchParams.get("redirect_url"), state: "s" });
  }
  if (p === "/accounts") return send(res, 200, { accounts: accounts.filter((a) => a.profileId === u.searchParams.get("profileId")) });
  if (p === "/media/presign") {
    if (!body.contentType || body.contentType === "application/octet-stream") return send(res, 400, { error: "bad type" });
    const key = `temp/${Date.now()}_${body.filename}`;
    return send(res, 200, { uploadUrl: `http://localhost:${port}/upload/${key}`, publicUrl: `https://media.zernio.test/${key}`, key, expiresIn: 3600 });
  }
  if (p === "/posts" && req.method === "POST") {
    lastPost = body;
    const idem = req.headers["idempotency-key"];
    const existing = [...posts.values()].find((x) => x.idem === idem);
    if (existing) return send(res, 200, { post: existing });
    for (const m of [...(body.mediaItems ?? []), ...body.platforms.flatMap((x) => x.customMedia ?? [])]) {
      const key = m.url.replace("https://media.zernio.test/", "");
      if (!uploads.has(key)) return send(res, 400, { error: `media not uploaded: ${m.url}` });
    }
    const ig = body.platforms.find((x) => x.platform === "instagram");
    if (ig && !(ig.customMedia ?? body.mediaItems)?.length) return send(res, 400, { error: "Instagram needs media" });
    const pid = id("post");
    const post = {
      _id: pid, idem, status: "published",
      platforms: body.platforms.map((x) => ({ platform: x.platform, accountId: x.accountId, status: "published", platformPostUrl: `https://${x.platform}.test/p/${pid}` })),
    };
    posts.set(pid, post);
    return send(res, 201, { post });
  }
  const getPost = p.match(/^\/posts\/(\w+)$/);
  if (getPost) return posts.has(getPost[1]) ? send(res, 200, { post: posts.get(getPost[1]) }) : send(res, 404, { error: "not found" });
  if (p === "/analytics") {
    const post = posts.get(u.searchParams.get("postId"));
    if (!post) return send(res, 404, { error: "not found" });
    return send(res, 200, {
      postId: post._id, status: "published",
      platformAnalytics: post.platforms.map((x, i) => ({ platform: x.platform, analytics: { impressions: 1200 + i * 300, reach: 900, views: 0, likes: 48 + i, comments: 9 + i, shares: 3, saves: 2 } })),
    });
  }
  return send(res, 404, { error: `no fake for ${req.method} ${p}` });
}).listen(port, () => console.log(`fake zernio on http://localhost:${port}/api/v1`));
