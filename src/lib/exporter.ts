import type { schema } from "@/db";
import type { BrainData } from "@/lib/brain";
import { renderPdf, renderPngs } from "@/lib/render";
import { deckHtml, documentHtml, quoteBody } from "@/lib/slides";
import { userFileDataUri } from "@/lib/files";

type Draft = typeof schema.draft.$inferSelect;

/** The exact HTML used for a carousel or quote card (same as the editor preview). */
export async function draftHtml(userId: string, brain: BrainData, d: Draft) {
  const [headshot, logo] = await Promise.all([userFileDataUri(userId, brain.kit.headshot), userFileDataUri(userId, brain.kit.logo)]);
  const o = { headshot, logo, aspect: d.data.aspect ?? "4:5" } as const;
  const html = d.kind === "quote"
    ? documentHtml([quoteBody(d.data.quote ?? { text: d.body }, brain.kit, o)], brain.kit, o.aspect)
    : deckHtml(d.data.slides ?? [], brain.kit, o);
  return { html, aspect: o.aspect };
}

export async function draftPngs(userId: string, brain: BrainData, d: Draft) {
  const { html, aspect } = await draftHtml(userId, brain, d);
  return renderPngs(html, aspect);
}

export async function draftPdf(userId: string, brain: BrainData, d: Draft) {
  const { html, aspect } = await draftHtml(userId, brain, d);
  return renderPdf(html, aspect);
}

export const draftFileBase = (d: Draft) => (d.title || d.kind).replace(/[^\w -]/g, "").trim().slice(0, 50) || d.kind;
