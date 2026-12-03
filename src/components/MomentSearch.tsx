"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { clock } from "@/lib/moments";
import { Icon } from "./ui";

type Hit = { id: string; name: string; at: number; text: string; clip: number | null };

/** "Find a moment": type what was said, get the spots across all your videos, each a tap away. */
export default function MomentSearch() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (q.trim().length < 2) { setHits(null); setErr(""); return; }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await fetch(`/api/projects/search?q=${encodeURIComponent(q.trim())}`, { signal: ctl.signal });
        if (!r.ok) throw new Error();
        setHits((await r.json()).results ?? []); setErr("");
      } catch (e) {
        if ((e as Error).name !== "AbortError") setErr("Search isn't available right now.");
      } finally { setBusy(false); }
    }, 300);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);

  const words = q.trim().toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const mark = (text: string) => text.split(" ").map((w, i) => {
    const on = words.some((x) => w.toLowerCase().replace(/[^a-z0-9]/g, "").startsWith(x.slice(0, Math.max(3, x.length - 3))));
    return <span key={i}>{i ? " " : ""}{on ? <mark className="rounded bg-accent/25 px-0.5 text-text">{w}</mark> : w}</span>;
  });

  return (
    <section className="mb-6" aria-label="Find a moment">
      <label className="field flex items-center gap-2 !py-0 focus-within:border-accent">
        <Icon name="search" className="h-[18px] w-[18px] flex-none text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a moment: type something you said" aria-label="Find a moment in your videos"
          className="min-w-0 flex-1 bg-transparent py-2.5 outline-none" />
        {busy && <span className="text-xs text-muted">Searching…</span>}
      </label>
      {err && <p className="mt-2 text-sm text-muted">{err}</p>}
      {hits && !err && (hits.length === 0
        ? <p className="mt-2 text-sm text-muted">Nothing found for “{q.trim()}”. Try a word you actually said.</p>
        : (
          <ul className="mt-3 grid gap-2">
            {hits.map((h, i) => (
              <li key={i}>
                <Link href={`/videos/${h.id}${h.clip ? `?clip=${h.clip}` : ""}`} className="card lift block p-3">
                  <span className="flex items-baseline justify-between gap-3 text-xs text-muted">
                    <span className="truncate font-medium text-text">{h.name}</span>
                    <span className="flex-none">{h.clip ? `Clip ${h.clip} · ` : ""}{clock(h.at)} in the original</span>
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-muted">…{mark(h.text)}…</span>
                </Link>
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}
