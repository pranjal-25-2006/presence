import { MAX_ATTACHMENT, saveAttachment } from "@/lib/attachments";
import { apiUser, bad, unauthorized } from "@/lib/server";

// POST /api/attachments?name=file.pdf with the file as the body -> { id, name, kind, chars }
export const maxDuration = 300;

export async function POST(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const name = (new URL(req.url).searchParams.get("name") || "").replace(/[\\/]/g, "_").slice(0, 120);
  if (!name) return bad("name is required");
  const len = Number(req.headers.get("content-length") || 0);
  if (len > MAX_ATTACHMENT) return bad("That file is too big. Attach files under 4 MB, or paste the text instead.", 413);
  try {
    const a = await saveAttachment(me.id, name, req.headers.get("content-type") || "", Buffer.from(await req.arrayBuffer()));
    return Response.json({ id: a.id, name: a.name, kind: a.kind, chars: a.chars });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Couldn't attach that file.");
  }
}
