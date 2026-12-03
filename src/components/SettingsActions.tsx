"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { authClient } from "@/lib/auth-client";

export default function SettingsActions({ plan, plans, dev, owner, email, avatarConsent }: { plan: string; plans: Record<string, string>; dev: boolean; owner: boolean; email: string; avatarConsent: boolean }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [gift, setGift] = useState({ email: "", credits: "500" });
  const [giftMsg, setGiftMsg] = useState("");
  return (
    <div className="grid gap-4">
      {dev && (
        <div className="grid gap-2">
          <p className="text-xs text-muted">Development only: switch plan without paying, to test limits.</p>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(plans).map(([k, v]) => (
              <button key={k} className={`chip ${plan === k ? "chip-on" : "hover:text-text"}`} onClick={async () => { await api("/api/plan", { body: { plan: k } }); router.refresh(); }}>{v}</button>
            ))}
          </div>
        </div>
      )}
      {owner && (
        <form className="grid gap-2" onSubmit={async (e) => {
          e.preventDefault();
          setGiftMsg("");
          try {
            const r = await api<{ left: number }>("/api/credits", { body: { email: gift.email || email, credits: Number(gift.credits) } });
            setGiftMsg(`Done. ${gift.email || "You"} now ${gift.email ? "has" : "have"} ${r.left.toLocaleString("en-IN")} credits.`);
            router.refresh();
          } catch (x) { setGiftMsg((x as Error).message); }
        }}>
          <p className="tag">Give credits (only you see this)</p>
          <div className="grid gap-2 sm:grid-cols-[1fr_7rem_auto]">
            <input className="field" type="email" value={gift.email} onChange={(e) => setGift({ ...gift, email: e.target.value })} placeholder="their email (empty = you)" aria-label="Email" />
            <input className="field" inputMode="numeric" value={gift.credits} onChange={(e) => setGift({ ...gift, credits: e.target.value })} aria-label="Credits" />
            <button className="btn btn-accent" type="submit">Add credits</button>
          </div>
          {giftMsg && <p className="text-sm text-muted">{giftMsg}</p>}
        </form>
      )}
      <div className="grid gap-2 border-t border-line pt-4">
        <p className="tag" data-pip="your-data">Your data</p>
        <a className="btn btn-ghost btn-sm w-fit" href="/api/account">Export everything (JSON)</a>
        {avatarConsent && (
          <button className="btn btn-ghost btn-sm w-fit" onClick={async () => { await api("/api/account", { method: "PATCH", body: { withdrawAvatarConsent: true } }); router.refresh(); }}>Withdraw avatar consent</button>
        )}
      </div>
      <details className="border-t border-line pt-4">
        <summary className="cursor-pointer text-sm text-danger">Delete my account</summary>
        <div className="mt-3 grid gap-2">
          <p className="text-sm text-muted">This permanently deletes your Brain, drafts, videos and files. It can&apos;t be undone. Type your email to confirm.</p>
          <input className="field" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={email} aria-label="Confirm email" />
          <button className="btn btn-sm w-fit !border-danger !bg-danger" disabled={confirm !== email} onClick={async () => {
            try { await api("/api/account", { method: "DELETE", body: { confirm } }); await authClient.signOut().catch(() => {}); router.push("/"); }
            catch (e) { setErr((e as Error).message); }
          }}>Delete everything</button>
          {err && <p className="text-sm text-danger">{err}</p>}
        </div>
      </details>
    </div>
  );
}
