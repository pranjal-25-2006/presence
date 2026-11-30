"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Icon, Logo } from "./ui";

const ITEMS = [
  { href: "/home", label: "This week", icon: "home" },
  { href: "/ideas", label: "Ideas", icon: "ideas" },
  { href: "/create", label: "Create", icon: "create" },
  { href: "/studio", label: "Studio", icon: "studio" },
  { href: "/videos", label: "Videos", icon: "video" },
  { href: "/calendar", label: "Calendar", icon: "calendar" },
  { href: "/analytics", label: "Analytics", icon: "analytics" },
  { href: "/brain", label: "Brand Brain", icon: "brain" },
  { href: "/settings", label: "Settings", icon: "settings" },
];
const MOBILE = ["/home", "/ideas", "/create", "/studio", "/calendar"];

export default function AppNav({ email, plan }: { email: string; plan: string }) {
  const path = usePathname();
  const router = useRouter();
  const active = (href: string) => path === href || path.startsWith(href + "/");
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
        </nav>
        <div className="mt-auto grid gap-2 px-2 text-xs text-muted">
          <span className="chip w-fit">{plan}</span>
          <span className="truncate" title={email}>{email}</span>
          <button className="w-fit text-left underline-offset-4 hover:text-text hover:underline"
            onClick={async () => { await authClient.signOut(); router.push("/"); router.refresh(); }}>
            Sign out
          </button>
        </div>
      </aside>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-bg/90 px-4 py-3 backdrop-blur lg:hidden">
        <Logo />
        <div className="flex items-center gap-3">
          <Link href="/brain" className="text-muted hover:text-text" aria-label="Brand Brain"><Icon name="brain" /></Link>
          <Link href="/settings" className="text-muted hover:text-text" aria-label="Settings"><Icon name="settings" /></Link>
        </div>
      </header>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Main">
        {ITEMS.filter((i) => MOBILE.includes(i.href)).map((it) => (
          <Link key={it.href} href={it.href} aria-current={active(it.href) ? "page" : undefined}
            className={`grid place-items-center gap-1 py-2.5 text-[.68rem] ${active(it.href) ? "text-accent" : "text-muted"}`}>
            <Icon name={it.icon} />{it.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
