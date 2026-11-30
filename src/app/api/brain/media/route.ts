import { apiUser, bad, loadBrain, saveBrain, saveUserFile, unauthorized } from "@/lib/server";

const MAX = 8 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg" };

// PUT /api/brain/media?kind=headshot|logo with the image as the body
export async function PUT(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const kind = new URL(req.url).searchParams.get("kind");
  if (kind !== "headshot" && kind !== "logo") return bad("kind must be headshot or logo");
  const ext = TYPES[req.headers.get("content-type") ?? ""];
  if (!ext) return bad("Use a PNG, JPG, WebP or SVG image.");
  const data = Buffer.from(await req.arrayBuffer());
  if (data.length > MAX) return bad("Images up to 8 MB.", 413);
  const name = `${kind}-${Date.now()}.${ext}`;
  saveUserFile(me.id, name, data);
  const { brain } = await loadBrain(me);
  brain.kit[kind] = name;
  await saveBrain(me, brain);
  return Response.json({ name });
}
