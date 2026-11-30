// Small user files (headshot, logo, attached documents and images) live in the database, so they
// survive restarts and every server sees them. On Vercel each request can land on a different
// machine and the disk resets, which is why uploads used to vanish on the live site.
// Big files (videos) never go here: they stay with the video engine (see src/lib/worker.ts).
import fs from "node:fs";
import path from "node:path";
import { and, eq, like } from "drizzle-orm";
import { db, schema } from "@/db";
import { userDir } from "@/lib/server";

/** The most a single upload can be on the hosted site (Vercel refuses request bodies over 4.5 MB). */
export const MAX_UPLOAD = 4 * 1024 * 1024;

const key = (userId: string, name: string) => `u/${userId}/${name}`;

export async function putFile(userId: string, name: string, data: Buffer, mime = "application/octet-stream") {
  const k = key(userId, name);
  await db.insert(schema.storedFile).values({ key: k, userId, mime, size: data.length, data })
    .onConflictDoUpdate({ target: schema.storedFile.key, set: { data, mime, size: data.length, createdAt: new Date() } });
}

/** The file's bytes, or null. Falls back to files saved on disk before files moved into the database. */
export async function getFile(userId: string, name: string): Promise<{ data: Buffer; mime: string } | null> {
  const row = await db.query.storedFile.findFirst({ where: eq(schema.storedFile.key, key(userId, name)) });
  if (row) return { data: row.data, mime: row.mime };
  const legacy = path.join(userDir(userId), name);
  if (!path.resolve(legacy).startsWith(path.resolve(userDir(userId)))) return null;
  try { return { data: fs.readFileSync(legacy), mime: mimeOf(name) }; } catch { return null; }
}

export async function deleteFile(userId: string, name: string) {
  await db.delete(schema.storedFile).where(eq(schema.storedFile.key, key(userId, name)));
}

/** Names under a folder, e.g. listFiles(user, "attachments/"). */
export async function listFiles(userId: string, prefix: string) {
  const rows = await db.select({ key: schema.storedFile.key }).from(schema.storedFile)
    .where(and(eq(schema.storedFile.userId, userId), like(schema.storedFile.key, `${key(userId, prefix)}%`)));
  return rows.map((r) => r.key.slice(key(userId, "").length));
}

export function mimeOf(name: string) {
  const ext = path.extname(name).slice(1).toLowerCase();
  return ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml",
    pdf: "application/pdf", json: "application/json", txt: "text/plain" } as Record<string, string>)[ext] ?? "application/octet-stream";
}

/** A brand image as a data URI for slides, covers and quote cards. */
export async function userFileDataUri(userId: string, name?: string) {
  if (!name) return undefined;
  const f = await getFile(userId, name);
  return f ? `data:${mimeOf(name)};base64,${f.data.toString("base64")}` : undefined;
}
