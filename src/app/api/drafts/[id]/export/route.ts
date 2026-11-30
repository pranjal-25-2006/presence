import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { draftFileBase, draftPdf, draftPngs } from "@/lib/exporter";
import { zip } from "@/lib/zip";
import { apiUser, bad, loadBrain, recordUsage, unauthorized } from "@/lib/server";

// GET ?format=pdf | zip | png[&slide=N] -> carousel PDF (LinkedIn), PNG set (Instagram), or one image
export const maxDuration = 300;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const d = await db.query.draft.findFirst({ where: and(eq(schema.draft.id, (await params).id), eq(schema.draft.userId, me.id)) });
  if (!d) return bad("Not found", 404);
  if (d.kind !== "carousel" && d.kind !== "quote") return bad("Only carousels and quote cards export as images.");
  const u = new URL(req.url);
  const format = u.searchParams.get("format") || (d.kind === "quote" ? "png" : "pdf");
  const { brain } = await loadBrain(me);
  const base = draftFileBase(d);
  try {
    if (format === "pdf") {
      const pdf = await draftPdf(me.id, brain, d);
      await recordUsage(me.id, "render", "pdf", { costUsd: 0.001 });
      return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${base}.pdf"` } });
    }
    const pngs = await draftPngs(me.id, brain, d);
    await recordUsage(me.id, "render", "png", { costUsd: 0.001 });
    if (format === "png") {
      const i = Math.max(0, Math.min(pngs.length - 1, Number(u.searchParams.get("slide") ?? 1) - 1));
      return new Response(new Uint8Array(pngs[i]), {
        headers: { "Content-Type": "image/png", "Content-Disposition": `attachment; filename="${base}${pngs.length > 1 ? `-${i + 1}` : ""}.png"` },
      });
    }
    const z = zip(pngs.map((p, i) => ({ name: `${base}-${String(i + 1).padStart(2, "0")}.png`, data: p })));
    return new Response(new Uint8Array(z), { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${base}-instagram.zip"` } });
  } catch (e) {
    return bad(e instanceof Error ? `Export failed: ${e.message}` : "Export failed", 500);
  }
}
