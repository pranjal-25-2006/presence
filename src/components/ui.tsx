import Link from "next/link";

export function Logo({ href = "/home" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 text-[1.15rem] font-semibold tracking-tight">
      <span className="relative inline-grid h-6 w-6 place-items-center rounded-[7px] bg-accent" aria-hidden>
        <span className="h-2.5 w-2.5 rounded-full border-2 border-[var(--on-accent)]" />
      </span>
      presence
    </Link>
  );
}

const PATHS: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z",
  ideas: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z",
  create: "M12 5v14M5 12h14",
  studio: "M15 10l5-3v10l-5-3M3 7h12v10H3z",
  calendar: "M4 6h16v14H4zM4 10h16M9 3v4M15 3v4",
  analytics: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  brain: "M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2 2 0 0 0-3-1zm6 0a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3 14.3H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.2 7.6l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 9.7 3.7V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1.3z",
  video: "M4 5h16v14H4zM10 9l5 3-5 3z",
  check: "M5 12l5 5L20 7",
  copy: "M8 8h12v12H8zM4 16V4h12",
  download: "M12 4v12m0 0l-5-5m5 5l5-5M4 20h16",
  arrow: "M5 12h14m-5-5 5 5-5 5",
  flame: "M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z",
  x: "M6 6l12 12M18 6 6 18",
  drag: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
  script: "M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4",
  send: "M21 3 3 10.5l7 2.5 2.5 7zM10 13l11-10",
  layers: "M12 3 3 8l9 5 9-5zM3 13l9 5 9-5",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  share: "M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4",
  image: "M4 5h16v14H4zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM20 15l-5-5L5 19",
};

export function Icon({ name, className = "h-[18px] w-[18px]" }: { name: keyof typeof PATHS | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={PATHS[name] ?? PATHS.sparkle} />
    </svg>
  );
}

/** A page's title, plus one plain sentence on what the page is for (`hint`). */
export function PageHead({ kicker, title, hint, children }: { kicker?: string; title: React.ReactNode; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4" data-kicker={kicker}>
      <div>
        <h1 className="display text-[2rem] sm:text-[2.6rem]">{title}</h1>
        {hint && <p className="mt-2 max-w-xl text-[.95rem] text-muted">{hint}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

/** Honest "this needs X" state. */
export function Connect({ what, children }: { what: string; children?: React.ReactNode }) {
  return (
    <div className="note">
      <p className="text-text"><span className="mr-2 inline-block h-2 w-2 rounded-full bg-muted align-middle" />Connect {what} to enable this.</p>
      {children && <div className="mt-1.5 text-sm">{children}</div>}
    </div>
  );
}

/** The four steps, in order: an idea, a script, a video (record, AI avatar or edit), then post to your socials. */
export const FLOW = [
  { href: "/ideas", n: 1, label: "Idea", sub: "Pick one", icon: "ideas" },
  { href: "/create", n: 2, label: "Script", sub: "Or a post", icon: "script" },
  { href: "/studio", n: 3, label: "Video", sub: "Record or edit", icon: "studio" },
  { href: "/calendar", n: 4, label: "Post", sub: "To your socials", icon: "send" },
] as const;

export function FlowSteps({ at, className = "mb-6" }: { at?: 1 | 2 | 3 | 4; className?: string }) {
  return (
    <nav aria-label="How it works" className={className}>
      <ol className="flow">
        {FLOW.map((s) => (
          <li key={s.n}>
            <Link href={s.href} className={`flow-step ${at === s.n ? "is-on" : at && s.n < at ? "is-past" : ""}`} aria-current={at === s.n ? "step" : undefined}>
              <span className="flow-n">{s.n}</span>
              <span className="min-w-0"><span className="block font-semibold leading-tight">{s.label}</span><span className="block truncate text-[.68rem] text-muted">{s.sub}</span></span>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
