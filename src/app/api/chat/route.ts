import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ChatMessage } from "@/db/schema";
import { aiChatStream, aiEnabled } from "@/lib/ai";
import { loadAttachments } from "@/lib/attachments";
import { chatFiles, fileAction, routeOf, runPip } from "@/lib/pip";
import { apiUser, bad, LimitError, loadBrain, refundCredits, spendCredits, unauthorized } from "@/lib/server";

export const maxDuration = 300;

export async function GET() {
  const me = await apiUser();
  if (!me) return unauthorized();
  const rows = await db.select({ id: schema.chat.id, title: schema.chat.title, updatedAt: schema.chat.updatedAt }).from(schema.chat)
    .where(eq(schema.chat.userId, me.id)).orderBy(desc(schema.chat.updatedAt)).limit(50);
  return Response.json({ chats: rows });
}

const now = () => new Date().toISOString();

/**
 * Send a message: { chatId?, message, attachments?: id[] }. Questions stream Pip's answer as plain text; requests to do
 * something (write, schedule, edit a video…) run the action and return Pip's reply. Headers carry the chat id
 * and any navigation the action wants (X-Pip-Href).
 */
export async function POST(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => ({}));
  const message = String(b.message || "").trim().slice(0, 4000);
  if (!message) return bad("Say something to Pip.");
  const { brain, plan } = await loadBrain(me);

  let c = b.chatId ? await db.query.chat.findFirst({ where: and(eq(schema.chat.id, String(b.chatId)), eq(schema.chat.userId, me.id)) }) : undefined;
  if (!c) {
    const id = randomUUID();
    const title = message.replace(/\s+/g, " ").slice(0, 60);
    await db.insert(schema.chat).values({ id, userId: me.id, title });
    c = (await db.query.chat.findFirst({ where: eq(schema.chat.id, id) }))!;
  }
  const history = c.messages;
  const files = await loadAttachments(me.id, b.attachments);
  const userMsg: ChatMessage = { role: "user", content: message, at: now(), ...(files.length ? { files: files.map((f) => ({ name: f.name, kind: f.kind })) } : {}) };
  const save = async (reply: ChatMessage) => {
    await db.update(schema.chat).set({ messages: [...history, userMsg, reply].slice(-200), updatedAt: new Date() }).where(eq(schema.chat.id, c!.id));
  };
  const headers: Record<string, string> = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Chat-Id": c.id };

  const ctx = { path: "/pip" };
  const route = await routeOf(me, brain, message, ctx);
  if (route.intent !== "chat" || !aiEnabled() || (files.length && fileAction(message))) {
    const r = await runPip(me, brain, plan, message, ctx, route, files);
    const href = r.actions.find((a) => a.type === "navigate")?.href;
    const hl = r.actions.find((a) => a.type === "highlight");
    await save({ role: "assistant", content: r.reply, at: now(), intent: r.intent, href });
    return new Response(r.reply, { headers: { ...headers, "X-Pip-Intent": r.intent, ...(href ? { "X-Pip-Href": href } : {}), ...(hl ? { "X-Pip-Highlight": encodeURIComponent(JSON.stringify(hl)) } : {}) } });
  }

  // a conversation: stream the answer, and save it once complete
  let receipt: string;
  try { receipt = await spendCredits(me.id, "chat", "chat"); }
  catch (e) { if (e instanceof LimitError) return bad(e.message, 402); throw e; }
  const turns = history.map((m) => ({ role: m.role, content: m.content }));
  const source = aiChatStream(me.id, brain, turns, message, chatFiles(files));
  let text = "";
  const dec = new TextDecoder();
  const tee = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) { text += dec.decode(chunk, { stream: true }); controller.enqueue(chunk); },
    async flush() {
      if (!text.trim()) await refundCredits(receipt);
      await save({ role: "assistant", content: text, at: now(), intent: "chat" });
    },
  });
  return new Response(source.pipeThrough(tee), { headers: { ...headers, "X-Pip-Intent": "chat" } });
}
