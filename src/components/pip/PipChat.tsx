"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import { Icon as Iconify } from "@iconify/react";
import Pip3D from "./Pip3D";
import { PipAvatar, type PipMood } from "./AskPip";
import { AttachButton, AttachChips, useAttach, useDrop } from "./Attach";
import { startEditFromPrompt } from "@/lib/upload";

type Msg = { role: "user" | "assistant"; content: string; intent?: string; href?: string; pending?: boolean; files?: { name: string; kind: string }[] };
type ChatRow = { id: string; title: string; updatedAt: string };

const STARTERS = [
  { icon: "solar:calendar-mark-linear", text: "What should I post this week?" },
  { icon: "solar:magic-stick-3-linear", text: "Brainstorm 10 hooks about hiring your first team" },
  { icon: "solar:graph-up-linear", text: "How do I grow on LinkedIn from 500 to 5,000 followers?" },
  { icon: "solar:videocamera-record-linear", text: "What makes a talking-head reel keep people watching?" },
];

/** Inline formatting: **bold**, *italic*, `code`, [links](https://…). Built as React nodes (no raw HTML). */
function inline(text: string, key: string) {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("**")) out.push(<strong key={`${key}-${i++}`} className="font-semibold text-text">{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={`${key}-${i++}`} className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[.85em]">{t.slice(1, -1)}</code>);
    else if (t.startsWith("[")) { const label = t.slice(1, t.indexOf("]")); out.push(<a key={`${key}-${i++}`} href={m[2]} target="_blank" rel="noreferrer" className="text-[var(--accent-2)] underline underline-offset-2">{label}</a>); }
    else out.push(<em key={`${key}-${i++}`}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** A small Markdown subset: headings, lists, quotes, code blocks, paragraphs. */
export function Rich({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  let k = 0;
  for (let i = 0; i < lines.length; ) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith("```")) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) body.push(lines[i++]);
      i++;
      blocks.push(<pre key={k++} className="overflow-x-auto rounded-xl border border-line bg-bg p-3 font-mono text-[.82rem] leading-relaxed">{body.join("\n")}</pre>);
      continue;
    }
    const h = l.match(/^(#{1,4})\s+(.*)/);
    if (h) { blocks.push(<p key={k++} className="mt-2 font-semibold text-text">{inline(h[2], `h${k}`)}</p>); i++; continue; }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      const ordered = /^\s*\d+[.)]/.test(l);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ""));
      const Tag = ordered ? "ol" : "ul";
      blocks.push(<Tag key={k++} className={`grid gap-1.5 pl-5 ${ordered ? "list-decimal" : "list-disc"} marker:text-muted`}>{items.map((it, j) => <li key={j}>{inline(it, `l${k}-${j}`)}</li>)}</Tag>);
      continue;
    }
    if (l.startsWith(">")) { blocks.push(<blockquote key={k++} className="border-l-2 border-[var(--accent-2)] pl-3 text-muted">{inline(l.replace(/^>\s?/, ""), `q${k}`)}</blockquote>); i++; continue; }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|>|\s*([-*•]|\d+[.)])\s)/.test(lines[i])) para.push(lines[i++]);
    blocks.push(<p key={k++}>{para.map((p, j) => <Fragment key={j}>{j > 0 && <br />}{inline(p, `p${k}-${j}`)}</Fragment>)}</p>);
  }
  return <div className="grid gap-3 leading-relaxed">{blocks}</div>;
}

export default function PipChat({ firstName, ai }: { firstName: string; ai: boolean }) {
  const router = useRouter();
  const [chats, setChats] = useState<ChatRow[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const att = useAttach();
  const drop = useDrop(att.add);

  const loadList = async () => { const r = await fetch("/api/chat"); if (r.ok) setChats((await r.json()).chats); };
  useEffect(() => { void loadList(); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs]);

  async function open(id: string) {
    setListOpen(false);
    const r = await fetch(`/api/chat/${id}`);
    if (!r.ok) return;
    const { chat } = await r.json();
    setChatId(id);
    setMsgs(chat.messages);
  }
  function fresh() { setChatId(null); setMsgs([]); setListOpen(false); input.current?.focus(); }
  async function remove(id: string) {
    await fetch(`/api/chat/${id}`, { method: "DELETE" });
    if (id === chatId) fresh();
    await loadList();
  }

  const reply = (content: string, extra: Partial<Msg> = {}) => setMsgs((x) => x.map((y, i) => (i === x.length - 1 ? { ...y, content, ...extra } : y)));

  async function send(message: string) {
    const ready = att.items.filter((a) => a.state === "ready");
    const m = message.trim() || (ready.length ? (att.videos.length ? "Edit this video" : "What can you do with this?") : "");
    if (!m || busy || att.uploading) return;
    setText("");
    if (input.current) input.current.style.height = "auto";
    setBusy(true);
    const ids = att.ids, videos = att.videos, named = att.named;
    att.clear();
    setMsgs((x) => [...x, { role: "user", content: m, files: named.length ? named : undefined }, { role: "assistant", content: "", pending: true }]);
    if (videos.length) {
      try {
        reply("Uploading your video…");
        const { id, template } = await startEditFromPrompt(m, videos, (p, failing) => reply(failing ? "Connection dropped, retrying… nothing is lost." : `Uploading ${Math.round(p * 100)}%…`));
        reply(`Editing it as **${template.name}**. It takes a few minutes; the editor shows each step.`, { pending: false, href: `/videos/${id}`, intent: "video_new" });
      } catch (e) { reply((e as Error).message, { pending: false }); }
      setBusy(false);
      return;
    }
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId, message: m, attachments: ids }) });
      if (!r.ok || !r.body) throw new Error((await r.json().catch(() => ({}))).error || "Pip couldn't answer that.");
      const id = r.headers.get("X-Chat-Id");
      const href = r.headers.get("X-Pip-Href") ?? undefined;
      const intent = r.headers.get("X-Pip-Intent") ?? undefined;
      const hl = r.headers.get("X-Pip-Highlight");
      if (id && id !== chatId) setChatId(id);
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        setMsgs((x) => x.map((y, i) => (i === x.length - 1 ? { ...y, content: acc } : y)));
      }
      setMsgs((x) => x.map((y, i) => (i === x.length - 1 ? { ...y, content: acc, pending: false, href, intent } : y)));
      if (intent && intent !== "chat" && intent !== "help") router.refresh();
      if (intent === "tour") setTimeout(() => window.dispatchEvent(new CustomEvent("pip:tour")), 300);
      // "how do I…": go there and point at it
      if (hl && (intent === "guide" || intent === "settings")) {
        const h = JSON.parse(decodeURIComponent(hl)) as { target: string; text: string };
        if (href && intent === "guide") router.push(href);
        setTimeout(() => window.dispatchEvent(new CustomEvent("pip:highlight", { detail: { target: h.target, text: h.text } })), 300);
      }
      await loadList();
    } catch (e) {
      setMsgs((x) => x.map((y, i) => (i === x.length - 1 ? { ...y, content: (e as Error).message, pending: false } : y)));
    }
    setBusy(false);
    input.current?.focus();
  }

  const mood: PipMood = busy ? "thinking" : "happy";
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const composer = (centered: boolean) => (
        <form className={`chat-composer ${centered ? "is-centered" : ""} ${drop.over ? "!border-[var(--accent)]" : ""}`} {...drop.props} onSubmit={(e) => { e.preventDefault(); void send(text); }}
          onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); att.add(e.clipboardData.files); } }}>
          <AttachChips items={att.items} remove={att.remove} />
          <textarea ref={input} rows={1} value={text} autoFocus placeholder="Ask Pip anything, or tell it what to make…" aria-label="Message Pip"
            onChange={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(220, e.target.scrollHeight)}px`; }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }}
            className="max-h-56 w-full resize-none bg-transparent px-1 text-[1rem] leading-6 outline-none placeholder:text-[#64646e]" />
          <div className="flex items-center gap-2 pt-2">
            <AttachButton onFiles={att.add} disabled={busy} />
            <span className="min-w-0 truncate text-xs text-muted">{att.uploading ? "Reading your file…" : drop.over ? "Drop to attach" : "Attach videos, docs or images. Pip can make mistakes; check facts and numbers."}</span>
            <button className="askpip-send ml-auto !h-9 !w-9 flex-none" disabled={busy || att.uploading || (!text.trim() && !att.items.some((a) => a.state === "ready"))} aria-label="Send"><Iconify icon="solar:arrow-up-linear" className="h-4 w-4" /></button>
          </div>
        </form>
  );

  return (
    <div className="chat-shell">
      <aside className={`chat-list ${listOpen ? "is-open" : ""}`} aria-label="Conversations">
        <button className="btn btn-accent w-full" onClick={fresh}><Iconify icon="solar:pen-new-square-linear" className="h-4 w-4" />New chat</button>
        <p className="tag mb-1 mt-5">Recent</p>
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
          {chats.map((c) => (
            <li key={c.id} className={`group flex items-center rounded-lg ${c.id === chatId ? "bg-surface-2" : "hover:bg-surface-2"}`}>
              <button className="min-w-0 flex-1 truncate px-2.5 py-2 text-left text-sm" onClick={() => open(c.id)}>{c.title}</button>
              <button className="px-2 text-muted opacity-0 hover:text-danger group-hover:opacity-100 focus:opacity-100" aria-label={`Delete ${c.title}`} onClick={() => remove(c.id)}>×</button>
            </li>
          ))}
          {!chats.length && <li className="px-2.5 py-2 text-sm text-muted">No chats yet.</li>}
        </ul>
      </aside>

      <section className="chat-main">
        <div className="mb-2 flex items-center justify-between lg:hidden">
          <button className="btn btn-ghost btn-sm" onClick={() => setListOpen((o) => !o)} aria-expanded={listOpen}><Iconify icon="solar:history-linear" className="h-4 w-4" />Chats</button>
          <button className="btn btn-ghost btn-sm" onClick={fresh}>New chat</button>
        </div>

        {msgs.length === 0 ? (
          <div className="chat-empty">
            <div className="mx-auto h-40 w-40 sm:h-48 sm:w-48"><Pip3D state="wave" className="h-full w-full" label="Pip waving hello" /></div>
            <h1 className="display mt-2 text-center text-4xl sm:text-5xl">{greet}, {firstName}. <span className="serif normal-case text-accent">What&apos;s up?</span></h1>
            <p className="mx-auto mt-3 max-w-md text-center text-muted">Ask me anything about your brand, content or videos, or tell me what to make. I know your brand profile.</p>
            <div className="mx-auto mt-7 max-w-2xl">{composer(true)}</div>
            {!ai && <p className="note mx-auto mt-5 max-w-lg text-center">Open questions need AI writing, which isn't switched on yet. I can already write, edit, schedule and start videos when you ask.</p>}
            <div className="mx-auto mt-8 grid max-w-2xl gap-2.5 sm:grid-cols-2">
              {STARTERS.map((s) => (
                <button key={s.text} className="starter" onClick={() => send(s.text)}><Iconify icon={s.icon} className="h-5 w-5 flex-none text-[var(--accent-2)]" /><span>{s.text}</span></button>
              ))}
            </div>
          </div>
        ) : (
          <ol className="chat-log" aria-live="polite">
            {msgs.map((m, i) => (
              <li key={i} className={m.role === "user" ? "flex justify-end" : "flex gap-3"}>
                {m.role === "user" ? (
                  <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-surface-2 px-4 py-2.5">{m.content}{m.files?.length ? <span className="mt-1.5 flex flex-wrap gap-1.5">{m.files.map((f) => <span key={f.name} className="chip !text-[.7rem]"><Iconify icon={f.kind === "image" ? "solar:gallery-linear" : f.kind === "video" ? "solar:videocamera-record-linear" : "solar:document-text-linear"} />{f.name}</span>)}</span> : null}</div>
                ) : (
                  <>
                    <PipAvatar mood={m.pending ? mood : "idle"} size={34} className="mt-0.5" />
                    <div className="min-w-0 flex-1 pt-1 text-[.97rem] text-[#d9d9df]">
                      {m.pending && !m.content ? <span className="flex gap-1 py-2" aria-label="Pip is thinking"><i className="pip-dot" /><i className="pip-dot" /><i className="pip-dot" /></span> : <Rich text={m.content} />}
                      {m.href && <Link href={m.href} className="btn btn-sm mt-3">Open it<Iconify icon="solar:arrow-right-linear" className="h-4 w-4" /></Link>}
                    </div>
                  </>
                )}
              </li>
            ))}
            <div ref={end} />
          </ol>
        )}
        {msgs.length > 0 && composer(false)}

      </section>
    </div>
  );
}
