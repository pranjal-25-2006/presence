import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { isoWeek } from "@/lib/brain";
import { userInsights } from "@/lib/insights";

/** The weekly report email: streak, what's scheduled, what to record. Built only from real data. */
export async function weeklyReport(userId: string, name: string) {
  const ins = await userInsights(userId);
  const week = isoWeek();
  const scheduled = ins.drafts.filter((d) => d.scheduledAt && isoWeek(d.scheduledAt) === week && d.status !== "posted");
  const waiting = ins.drafts.filter((d) => d.status === "draft").length;
  const recorded = (await db.select({ c: schema.project.createdAt }).from(schema.project).where(and(eq(schema.project.userId, userId))))
    .some((p) => isoWeek(p.c) === week);
  const lines = [
    `Hi ${name.split(" ")[0] || "there"},`,
    "",
    ins.streak ? `${ins.streak} week${ins.streak === 1 ? "" : "s"} in a row. Keep it going.` : "Post one thing this week to start a streak.",
    `This week: ${scheduled.length} post${scheduled.length === 1 ? "" : "s"} scheduled${waiting ? `, ${waiting} draft${waiting === 1 ? "" : "s"} waiting for your OK` : ""}${recorded ? "." : ", 1 video to record (about 5 minutes)."}`,
    ...(ins.insights[0] ? ["", `What's working: ${ins.insights[0].text}`] : []),
    "",
    "Open Presence to approve the week.",
  ];
  return { subject: ins.streak ? `${ins.streak} week${ins.streak === 1 ? "" : "s"} in a row · your week in Presence` : "Your week in Presence", text: lines.join("\n") };
}
