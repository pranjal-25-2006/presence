"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { startTour } from "./pip/Spotlight";
import { Icon, Logo } from "./ui";

// Plain names, in the order the work goes: idea → script → video → post. The rest sit under "More".
const ITEMS = [
  { href: "/home", label: "Home", short: "Home", icon: "home" },
  { href: "/ideas", label: "1 · Ideas", short: "Ideas", icon: "ideas" },
  { href: "/create", label: "2 · Scripts & posts", short: "Scripts", icon: "script" },
  { href: "/studio", label: "3 · Make a video", short: "Video", icon: "studio" },
  { href: "/calendar", label: "4 · Post & schedule", short: "Post", icon: "send" },
];
const MORE = [
  { href: "/videos", label: "My videos", icon: "video" },
  { href: "/brain", label: "My brand", icon: "brain" },
  { href: "/analytics", label: "Results", icon: "analytics" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

export default function AppNav({ email, plan }: { email: string; plan: string }) {
  const path = usePathname();
  const router = useRouter();
  const active = (href: string) => path === href || path.startsWith(href + "/");
  const signOut = async () => { await authClient.signOut(); router.push("/"); router.refresh(); };
  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-bg px-4 py-6 lg:flex">
        <div className="mb-8 px-2"><Logo /></div>
        <nav className="grid gap-1" aria-label="Main">
          {ITEMS.map((it) => (
            <Link key={it.href} href={it.href} className="nav-link" aria-current={active(it.href) ? "page" : undefined}>
              <Icon name={it.icon} />{it.label}
            </Link>
          ))}
          <p className="tag mb-1 mt-5 px-3">More</p>
          {MORE.map((it) => (
            <Link key={it.href} href={it.href} className="nav-link" aria-current={active(it.href) ? "page" : undefined}>
              <Icon name={it.icon} />{it.label}
            </Link>
          ))}
          <button className="nav-link mt-3 text-left" onClick={startTour}><Icon name="sparkle" />Show me around</button>
        </nav>
        <div className="mt-auto grid gap-2 px-2 text-xs text-muted">
          <span className="chip w-fit">{plan}</span>
          <span className="truncate" title={email}>{email}</span>
          <button className="w-fit text-left underline-offset-4 hover:text-text hover:underline"
            onClick={signOut}>
            Sign out
          </button>
        </div>
      </aside>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-bg/90 px-4 py-3 backdrop-blur lg:hidden">
        <Logo />
        <details className="relative">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm text-muted">More<span aria-hidden>▾</span></summary>
          <div className="card absolute right-0 top-11 z-40 grid w-52 gap-1 p-2 shadow-xl">
            {MORE.map((it) => (
              <Link key={it.href} href={it.href} className="nav-link" aria-current={active(it.href) ? "page" : undefined}
                onClick={(e) => (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open")}>
                <Icon name={it.icon} />{it.label}
              </Link>
            ))}
            <button className="nav-link text-left" onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open"); startTour(); }}><Icon name="sparkle" />Show me around</button>
            <button className="nav-link text-left" onClick={signOut}><Icon name="arrow" />Sign out</button>
          </div>
        </details>
      </header>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Main">
        {ITEMS.map((it) => (
          <Link key={it.href} href={it.href} aria-current={active(it.href) ? "page" : undefined}
            className={`grid place-items-center gap-1 py-2.5 text-[.72rem] ${active(it.href) ? "text-accent" : "text-muted"}`}>
            <Icon name={it.icon} />{it.short}
          </Link>
        ))}
      </nav>
    </>
  );
}
