import { AiOff, aiEnabled, aiVoice, WRITER } from "@/lib/ai";
import { analyzeVoice } from "@/lib/brain";
import { apiUser, bad, LimitError, loadBrain, refundCredits, saveBrain, spendCredits, unauthorized } from "@/lib/server";

// Builds the voice profile: local stats always; tone and habits from AI when connected.
export async function POST() {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { brain } = await loadBrain(me);
  if (brain.samples.length < 1) return bad("Paste at least one of your own posts or a transcript first.");
  const local = analyzeVoice(brain.samples);
  let receipt: string | null = null;
  if (aiEnabled()) {
    try { receipt = await spendCredits(me.id, "voice", "voice"); }
    catch (e) { if (e instanceof LimitError) return bad(e.message, 402); throw e; }
  }
  try {
    const v = await aiVoice(me.id, brain);
    brain.voice = { stats: local.stats, summary: v.summary, tone: v.tone, doList: v.doList, dontList: v.dontList, by: WRITER, updatedAt: new Date().toISOString() };
  } catch (e) {
    await refundCredits(receipt);
    if (!(e instanceof AiOff)) return bad(e instanceof Error ? e.message : "Voice analysis failed.", 502);
    brain.voice = local;
  }
  await saveBrain(me, brain);
  return Response.json({ voice: brain.voice });
}
