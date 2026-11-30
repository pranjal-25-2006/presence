import { aiEnabled, aiVideoPlan } from "@/lib/ai";
import { apiUser, loadBrain, unauthorized } from "@/lib/server";
import { defaultPlan, describePlan, parseBrief, sanitizePlan } from "@/lib/videoPlan";

// { brief, plan? } -> Pip's edit plan for a video, described in plain words. Rules first; AI refines free-form briefs.
export async function POST(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => ({}));
  const { brain } = await loadBrain(me);
  const k = brain.kit;
  const base = sanitizePlan(b.plan, defaultPlan({ captionStyle: k.captionStyle, lowerThird: k.lowerThird, intro: k.intro, outro: k.outro }));
  const brief = String(b.brief || "").slice(0, 1000);
  let { plan } = parseBrief(brief, base);
  let by = "rules";
  if (aiEnabled() && brief.trim().length > 3) {
    try {
      const a = await aiVideoPlan(me.id, brain, brief, plan);
      plan = sanitizePlan({
        ...plan, ...a, targetSeconds: a.targetSeconds ?? undefined, hook: a.hook ?? plan.hook,
        grade: { ...plan.grade, ...(a.warmth ? { warmth: a.warmth } : {}) },
      }, plan);
      by = "ai";
    } catch { /* keep the rule-based plan */ }
  }
  return Response.json({ plan, lines: describePlan(plan), by });
}
