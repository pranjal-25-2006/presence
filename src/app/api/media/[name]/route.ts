import { getFile } from "@/lib/files";
import { apiUser, unauthorized } from "@/lib/server";

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml" };

// The signed-in user's own brand images (headshot, logo).
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { name } = await params;
  if (!/^(headshot|logo)-\d+\.(png|jpg|webp|svg)$/.test(name)) return new Response("Not found", { status: 404 });
  const f = await getFile(me.id, name);
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.data), { headers: { "Content-Type": MIME[name.split(".").pop()!], "Cache-Control": "private, max-age=31536000, immutable" } });
}
