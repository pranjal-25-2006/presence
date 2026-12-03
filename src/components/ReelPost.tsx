"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { DraftData } from "@/db/schema";
import { api } from "@/lib/client";
import { defaultTargets, PLATFORMS } from "@/lib/platforms";
import { PipAvatar } from "./pip/AskPip";
import SocialAccounts from "./SocialAccounts";
import { Icon } from "./ui";

type Account = { id: string; platform: string; username: string; active: boolean };
type Social = { enabled: boolean; canAutoPost: boolean; accounts: Account[]; reels?: { targets: string[]; remember: boolean } | null };
type Draft = { id: string; body: string; status: string; scheduledAt: string | null; data: DraftData };

/**
 * The last step of a reel, right under the video: Pip's caption, where it goes, and one tap to approve.
 * Nothing is posted until the user taps Approve. "Remember" only skips the question of which socials.
 */
export default function ReelPost({ projectId, clip }: { projectId: string; clip: number }) {
  const [d, setD] = useState<Draft | null>(null);
  const [s, setS] = useState<Social | null>(null);
  const [caption, setCaption] = useState("");
  const [targets, setTargets] = useState<string[]>([]);
  const [remember, setRemember] = useState(false);
  const [picking, setPicking] = useState(true);
  const [later, setLater] = useState(false);
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [adding, setAdding] = useState(false);

  // the caption is written the first time this clip is opened; after that the same post comes back
  useEffect(() => {
    let off = false;
    setD(null); setErr("");
    void (async () => {
      try {
        // back from connecting an account: fetch it first, then tick it
        const just = new URLSearchParams(location.search).get("connected");
        if (just) {
          await api("/api/social/sync", { method: "POST" }).catch(() => {});
          history.replaceState(null, "", location.pathname);
        }
        const [{ id }, social] = await Promise.all([
          api<{ id: string }>(`/api/projects/${projectId}/clips/${clip}/post`, { method: "POST" }),
          api<Social>("/api/social").catch(() => null),
        ]);
        const { draft } = await api<{ draft: Draft }>(`/api/drafts/${id}`);
        if (off) return;
        setD(draft); setCaption(draft.body); applySocial(social, draft);
        if (just && social) {
          const added = social.accounts.filter((a) => a.active && a.platform === just).map((a) => a.id);
          setTargets((t) => [...new Set([...t, ...added])]); setPicking(true);
        }
      } catch (e) { if (!off) setErr((e as Error).message); }
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, clip]);

  function applySocial(x: Social | null, draft: Draft | null = d) {
    setS(x);
    if (!x) return;
    const active = x.accounts.filter((a) => a.active);
    const live = (ids?: string[]) => (ids ?? []).filter((t) => active.some((a) => a.id === t));
    const saved = live(x.reels?.targets);
    const mine = live(draft?.data.targets);
    const start = mine.length ? mine : saved.length ? saved : defaultTargets("video", active);
    setTargets(start);
    setRemember(!!x.reels?.remember);
    setPicking(!(x.reels?.remember && saved.length));
  }

  // accounts changed while the panel is open (one was just connected here): keep their picks, tick the new ones
  function accountsChanged(x: Social) {
    const before = new Set((s?.accounts ?? []).filter((a) => a.active).map((a) => a.id));
    if (!before.size) return applySocial(x);
    setS(x);
    const added = x.accounts.filter((a) => a.active && !before.has(a.id)).map((a) => a.id);
    if (added.length) setTargets((t) => [...new Set([...t, ...added])]);
  }

  if (err && !d) return <p className="note warn" role="alert">{err}</p>;
  if (!d) {
    return (
      <div className="card flex items-center gap-3 p-4" data-pip="post-clip" role="status">
        <PipAvatar mood="thinking" size={40} />
        <p className="text-sm text-muted">Writing a caption for this reel…</p>
      </div>
    );
  }

  const accounts = (s?.accounts ?? []).filter((a) => a.active);
  const pub = d.data.publish;
  const posted = pub?.status === "published" || pub?.status === "partial" || d.status === "posted";
  const scheduled = d.status === "scheduled" && !!d.scheduledAt && !!d.data.autoPost;
  const canPost = !!s?.enabled && !!s.canAutoPost && accounts.length > 0;
  const live = targets.filter((t) => accounts.some((a) => a.id === t)); // a remembered account may have been removed since
  const names = (ids: string[]) => accounts.filter((a) => ids.includes(a.id)).map((a) => PLATFORMS[a.platform]?.label ?? a.platform);

  async function saveCaption() {
    if (!d || caption === d.body) return;
    const { draft } = await api<{ draft: Draft }>(`/api/drafts/${d.id}`, { method: "PATCH", body: { body: caption } });
    setD(draft);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(caption); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* the text is right there to select */ }
  }
  const toggle = (id: string) => setTargets((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));

  async function approve(mode: "now" | "later") {
    if (!d) return;
    setBusy(mode); setErr("");
    try {
      if (mode === "later" && (!when || new Date(when) <= new Date())) throw new Error("Pick a time in the future.");
      // their choice of socials is saved for next time; "remember" means Pip stops asking which ones
      await api("/api/social", { method: "PATCH", body: { reels: { targets: live, remember } } });
      const patch: Record<string, unknown> = { body: caption, targets: live, status: "approved" };
      if (mode === "later") Object.assign(patch, { autoPost: true, scheduledAt: new Date(when).toISOString() });
      let { draft } = await api<{ draft: Draft }>(`/api/drafts/${d.id}`, { method: "PATCH", body: patch });
      if (mode === "now") {
        const r = await api<{ publish: DraftData["publish"] }>(`/api/drafts/${d.id}/publish`, { body: { action: "now" } });
        draft = { ...draft, data: { ...draft.data, publish: r.publish }, status: r.publish?.status === "published" || r.publish?.status === "partial" ? "posted" : draft.status };
      }
      setD(draft); setLater(false);
      if (remember) setPicking(false);
    } catch (e) { setErr((e as Error).message); }
    setBusy("");
  }
  async function unschedule() {
    if (!d) return;
    setBusy("cancel");
    try { const { draft } = await api<{ draft: Draft }>(`/api/drafts/${d.id}`, { method: "PATCH", body: { scheduledAt: null, autoPost: false, status: "approved" } }); setD(draft); } catch (e) { setErr((e as Error).message); }
    setBusy("");
  }
  async function refresh() {
    if (!d) return;
    try { const r = await api<{ publish: DraftData["publish"] }>(`/api/drafts/${d.id}/publish`, { body: { action: "refresh" } }); setD({ ...d, data: { ...d.data, publish: r.publish } }); } catch (e) { setErr((e as Error).message); }
  }

  const say = posted ? "Your reel is posted." : scheduled ? "Your reel is scheduled." : "Your reel is ready. Want to post it?";
  const sub = posted ? "I'll pull in the results over the next few hours." : scheduled ? "It goes out on its own at that time." : "I wrote a caption. Change anything you like, check where it goes, then approve.";

  return (
    <section className="card grid gap-4 p-4" data-pip="post-clip" aria-label="Post this reel">
      <div className="flex items-center gap-3">
        <PipAvatar mood={posted ? "happy" : "talk"} size={40} />
        <div className="min-w-0">
          <p className="font-semibold leading-snug">{say}</p>
          <p className="text-sm text-muted">{sub}</p>
        </div>
      </div>

      <label className="grid gap-1.5">
        <span className="tag">Caption</span>
        <textarea className="field min-h-36 text-sm leading-relaxed" value={caption} disabled={posted || scheduled}
          onChange={(e) => setCaption(e.target.value)} onBlur={() => void saveCaption().catch(() => {})} />
      </label>

      {!posted && !scheduled && (
        !s?.enabled ? (
          <div className="grid gap-2">
            <p className="text-sm text-muted">Posting straight from Presence isn&apos;t switched on for this site yet. Copy the caption and download the video below.</p>
            <button className="btn btn-ghost" onClick={copy}><Icon name="copy" />{copied ? "Copied" : "Copy caption"}</button>
          </div>
        ) : accounts.length === 0 ? (
          <div className="grid gap-3">
            <p className="text-sm"><span className="font-semibold">Where should it go?</span> <span className="text-muted">Connect your socials once and I&apos;ll remember them.</span></p>
            <SocialAccounts onLoad={(x) => accountsChanged(x as Social)} />
          </div>
        ) : !s.canAutoPost ? (
          <div className="grid gap-2">
            <p className="text-sm text-muted">Posting from Presence is on the Pro and Studio plans. <Link href="/settings" className="underline">Upgrade</Link>, or copy the caption and post it yourself.</p>
            <button className="btn btn-ghost" onClick={copy}><Icon name="copy" />{copied ? "Copied" : "Copy caption"}</button>
          </div>
        ) : !picking ? (
          <p className="text-sm">
            Posting to <span className="font-semibold">{names(live).join(", ") || "nothing yet"}</span>.{" "}
            <button className="underline text-muted hover:text-text" onClick={() => setPicking(true)}>Change</button>
          </p>
        ) : (
          <div className="grid gap-2.5">
            <p className="text-sm font-semibold">Where should it go?</p>
            <div className="flex flex-wrap gap-2">
              {accounts.map((a) => (
                <button key={a.id} type="button" aria-pressed={targets.includes(a.id)} onClick={() => toggle(a.id)}
                  className={`chip !py-2 ${targets.includes(a.id) ? "chip-on" : ""}`}>
                  {targets.includes(a.id) && <Icon name="check" className="h-3 w-3" />}
                  {PLATFORMS[a.platform]?.label ?? a.platform}{a.username && <span className="opacity-60">@{a.username.replace(/^@/, "")}</span>}
                </button>
              ))}
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              <span>Next time, post to these without asking me which<span className="block text-xs text-muted">I&apos;ll still show you the caption and wait for your OK.</span></span>
            </label>
            {adding ? <SocialAccounts onLoad={(x) => accountsChanged(x as Social)} />
              : <button type="button" className="w-fit text-xs text-muted underline hover:text-text" onClick={() => setAdding(true)}>Add another account</button>}
          </div>
        )
      )}

      {canPost && !posted && !scheduled && (
        <div className="grid gap-2">
          {later ? (
            <>
              <label className="grid gap-1 text-sm"><span className="text-muted">When should it go out?</span>
                <input type="datetime-local" className="field" value={when} onChange={(e) => setWhen(e.target.value)} />
              </label>
              <button className="btn btn-accent w-full" disabled={!!busy || !live.length || !when} onClick={() => approve("later")}>
                {busy === "later" ? "Scheduling…" : "Approve and schedule"}
              </button>
              <button className="text-sm text-muted underline" onClick={() => setLater(false)}>Post now instead</button>
            </>
          ) : (
            <>
              <button className="btn btn-accent w-full" disabled={!!busy || !live.length} onClick={() => approve("now")}>
                <Icon name="send" />{busy === "now" ? "Posting…" : live.length ? `Approve and post to ${names(live).join(", ")}` : "Pick where it goes"}
              </button>
              <button className="btn btn-ghost w-full" disabled={!!busy} onClick={() => setLater(true)}>Schedule for later</button>
            </>
          )}
          <p className="text-center text-xs text-muted">Nothing is posted until you tap Approve.</p>
        </div>
      )}

      {scheduled && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Goes out {new Date(d.scheduledAt!).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} to {names(d.data.targets ?? []).join(", ")}.</span>
          <button className="underline text-muted hover:text-text" disabled={busy === "cancel"} onClick={unschedule}>Don&apos;t post it</button>
        </div>
      )}

      {pub && (
        <div className={`grid gap-1 rounded-xl border p-2.5 text-xs ${pub.status === "failed" ? "border-danger/50" : "border-line"}`} role="status">
          <p className="font-semibold">{pub.status === "published" ? "Posted" : pub.status === "partial" ? "Posted to some accounts" : pub.status === "publishing" ? "Posting…" : "Didn't post"}</p>
          {pub.results?.map((r) => (
            <p key={r.accountId} className="flex items-center gap-1.5">
              {r.status === "published" ? <Icon name="check" className="h-3 w-3 text-accent" /> : <span className="h-1.5 w-1.5 rounded-full bg-muted" />}
              {PLATFORMS[r.platform]?.label ?? r.platform}
              {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="underline">view</a>}
            </p>
          ))}
          {pub.error && <p className="text-danger">{pub.error}</p>}
          {pub.status === "publishing" && <button className="w-fit underline" onClick={refresh}>Check again</button>}
        </div>
      )}
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
    </section>
  );
}
