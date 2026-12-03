import { randomBytes } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";

export const newReviewToken = () => randomBytes(18).toString("base64url");

export async function reviewProject(token: string) {
  if (!/^[\w-]{20,40}$/.test(token)) return null;
  const p = await db.query.project.findFirst({ where: eq(schema.project.reviewToken, token) });
  return p && p.status === "done" ? p : null;
}

export async function reviewComments(projectId: string) {
  return db.select().from(schema.reviewComment).where(eq(schema.reviewComment.projectId, projectId)).orderBy(asc(schema.reviewComment.createdAt));
}

export const MAX_COMMENTS = 300;
