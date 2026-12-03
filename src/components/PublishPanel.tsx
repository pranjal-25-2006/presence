"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { DraftData } from "@/db/schema";
import { api } from "@/lib/client";
import { defaultTargets, PLATFORMS } from "@/lib/platforms";
import { Icon } from "./ui";

type Account = { id: string; platform: string; username: string; active: boolean };
type Social = { enabled: boolean; canAutoPost: boolean; accounts: Account[] };
type D = { id: string; kind: string; status: string; scheduledAt: string | null; data: DraftData };

/** Pick accounts, turn on auto-post, or post now. Talks to the posting service through /api. */
export default function PublishPanel({ d, onChange }: { d: D; onChange: (p: { data?: Partial<DraftData>; status?: string; postedAt?: string }) => void }) {
  const [s, setS] = useState<Social | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { void api<Social>("/api/social").then(setS).catch(() => setS(null)); }, []);

  if (!s) return null;
  if (!s.enabled) return <p className="text-xs text-muted">Posting straight from Presence isn't switched on yet. Copy the post and paste it into the app.</p>;
  const accounts = s.accounts.filter((a) => a.active);
  if (!accounts.length) return <p className="text-xs text-muted"><Link href="/calendar#accounts" className="underline">Connect your accounts</Link> to post from Presence.</p>;
  if (!s.canAutoPost) return <p className="text-xs text-muted">Posting from Presence is on the Pro and Studio plans. <Link href="/settings" className="underline">Upgrade</Link></p>;

  const targets = d.data.targets ?? defaultTargets(d.kind, accounts);
  const pub = d.data.publish;
  const save = async (body: Record<string, unknown>, data: Partial<DraftData>) => {
    onChange({ data });
    await api(`/api/drafts/${d.id}`, { method: "PATCH", body });
  };
  const toggle = (id: string) => {
    const next = targets.includes(id) ? targets.filter((t) => t !== id) : [...targets, id];
    void save({ targets: next }, { targets: next });
  };
  async function postNow() {
    setBusy(true); setErr("");
    try {
      if (!d.data.targets) await api(`/api/drafts/${d.id}`, { method: "PATCH", body: { targets } });
      const r = await api<{ publish: DraftData["publish"] }>(`/api/drafts/${d.id}/publish`, { body: { action: "now" } });
      onChange({ data: { publish: r.publish, targets }, ...(r.publish?.status === "published" || r.publish?.status === "partial" ? { status: "posted", postedAt: new Date().toISOString() } : {}) });
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  async function refresh() {
    try { const r = await api<{ publish: DraftData["publish"] }>(`/api/drafts/${d.id}/publish`, { body: { action: "refresh" } }); onChange({ data: { publish: r.publish } }); } catch (e) { setErr((e as Error).message); }
  }

  const done = pub?.status === "published" || pub?.status === "partial";
  return (
    <div className="grid gap-2 border-t border-line pt-3">
      <p className="text-xs text-muted">Post to</p>
      <div className="grid gap-1.5">
        {accounts.map((a) => (
          <label key={a.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={targets.includes(a.id)} disabled={done} onChange={() => toggle(a.id)} />
            {PLATFORMS[a.platform]?.label ?? a.platform}<span className="truncate text-xs text-muted">{a.username}</span>
          </label>
        ))}
      </div>
      {!done && d.status !== "posted" && (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={!!d.data.autoPost} onChange={(e) => void save({ autoPost: e.target.checked, ...(d.data.targets ? {} : { targets }) }, { autoPost: e.target.checked, targets })} />
            Post automatically at the scheduled time
          </label>
          {d.data.autoPost && !d.scheduledAt && <p className="text-xs text-muted">Pick a time above and press Schedule.</p>}
          <button className="btn btn-accent" disabled={busy || !targets.length || pub?.status === "publishing"} onClick={postNow}>
            {busy || pub?.status === "publishing" ? "Posting…" : "Post now"}
          </button>
        </>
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
      {err && <p className="text-xs text-danger" role="alert">{err}</p>}
    </div>
  );
}
