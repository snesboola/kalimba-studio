"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Home", icon: "⌂" },
  { href: "/library", label: "Songs", icon: "♫" },
  { href: "/import", label: "Import", icon: "+" },
  { href: "/practice", label: "Practice", icon: "▶" },
  { href: "/tuner", label: "Tuner", icon: "◎" },
  { href: "/settings", label: "Settings", icon: "⚙" },
];

export function AppNav() {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link href="/" className="text-lg font-semibold tracking-tight">
            <span className="text-accent">●</span> Kalimba Studio
          </Link>
          <nav className="hidden gap-1 sm:flex">
            {ITEMS.slice(1).map((i) => (
              <Link key={i.href} href={i.href} className={`rounded-lg px-3 py-1.5 text-sm ${active(i.href) ? "bg-surface-2 text-accent" : "text-muted hover:text-foreground"}`}>
                {i.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
        {ITEMS.map((i) => (
          <Link key={i.href} href={i.href} className={`flex flex-col items-center py-2 text-[11px] ${active(i.href) ? "text-accent" : "text-muted"}`}>
            <span className="text-lg leading-none" aria-hidden>
              {i.icon}
            </span>
            {i.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
