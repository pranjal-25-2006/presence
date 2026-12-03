"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { PLATFORMS } from "@/lib/platforms";
import { Connect } from "./ui";

type Account = { id: string; platform: string; username: string; active: boolean };
type Social = { enabled: boolean; canAutoPost: boolean; accounts: Account[] };
const ORDER = ["linkedin", "instagram", "twitter", "youtube", "tiktok", "threads", "facebook"];

export default function SocialAccounts({ onLoad }: { onLoad?: (s: Social) => void } = {}) {
  const [s, setS] = useState<Social | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  const load = async () => { const x = await api<Social>("/api/social"); setS(x); onLoad?.(x); };
  useEffect(() => {
    void (async () => {
      const just = new URLSearchParams(location.search).get("connected");
      if (just) {
        setMsg(`Checking your ${PLATFORMS[just]?.label ?? just} connection…`);
        try { await api("/api/social/sync", { method: "POST" }); setMsg(`${PLATFORMS[just]?.label ?? just} connected.`); } catch (e) { setMsg((e as Error).message); }
        history.replaceState(null, "", location.pathname + "#accounts");
      }
      await load();
    })();
  }, []);

  async function connect(platform: string) {
    setBusy(platform); setMsg("");
    try { const { url } = await api<{ url: string }>("/api/social/connect", { body: { platform, back: location.pathname } }); location.href = url; }
    catch (e) { setMsg((e as Error).message); setBusy(""); }
  }
  async function refresh() {
    setBusy("sync");
    try { await api("/api/social/sync", { method: "POST" }); await load(); setMsg("Up to date."); } catch (e) { setMsg((e as Error).message); }
    setBusy("");
  }
  async function remove(id: string) {
    await api(`/api/social/${id}`, { method: "DELETE" });
    await load();
  }

  if (!s) return <p className="text-sm text-muted">Loading…</p>;
  if (!s.enabled) {
    return <Connect what="your social accounts">Posting from Presence isn't switched on for this site yet. Once it is, you connect LinkedIn, Instagram, X, YouTube and more here, and Presence posts for you and brings back the results.</Connect>;
  }
  const active = s.accounts.filter((a) => a.active);
  return (
    <div className="grid gap-4">
      {!s.canAutoPost && <p className="note">You can connect accounts now. Posting from Presence and automatic results are on the Pro and Studio plans.</p>}
      {active.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {active.map((a) => (
            <li key={a.id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-sm">
              <span className="h-2 w-2 rounded-full bg-accent" aria-hidden />
              <span className="flex-1"><span className="font-semibold">{PLATFORMS[a.platform]?.label ?? a.platform}</span> <span className="text-muted">{a.username && `@${a.username.replace(/^@/, "")}`}</span></span>
              <button className="text-xs text-muted hover:text-danger" onClick={() => remove(a.id)}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {ORDER.map((p) => (
          <button key={p} className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => connect(p)}>
            {busy === p ? "Opening…" : `${active.some((a) => a.platform === p) ? "Add another" : "Connect"} ${PLATFORMS[p].label}`}
          </button>
        ))}
        <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={refresh}>{busy === "sync" ? "Checking…" : "Refresh"}</button>
      </div>
      {msg && <p className="text-sm text-muted" role="status">{msg}</p>}
      <p className="text-xs text-muted">Instagram must be a Business or Creator account. X charges per post through the posting service.</p>
    </div>
  );
}
