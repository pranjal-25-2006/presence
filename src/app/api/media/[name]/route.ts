import fs from "node:fs";
import path from "node:path";
import { apiUser, unauthorized, userDir } from "@/lib/server";

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml" };

// The signed-in user's own brand images (headshot, logo).
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { name } = await params;
  if (!/^(headshot|logo)-\d+\.(png|jpg|webp|svg)$/.test(name)) return new Response("Not found", { status: 404 });
  const f = path.join(userDir(me.id), name);
  if (!fs.existsSync(f)) return new Response("Not found", { status: 404 });
  return new Response(fs.readFileSync(f), { headers: { "Content-Type": MIME[name.split(".").pop()!], "Cache-Control": "private, max-age=31536000, immutable" } });
}
