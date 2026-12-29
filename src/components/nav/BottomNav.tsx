"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";
import { HelpIcon, HomeIcon, SearchIcon, UserIcon } from "@/components/ui/icons";
import { Logo } from "@/components/brand/Logo";
import { HomeLink } from "./HomeLink";

type Active = "home" | "search" | "makers" | null;

const ITEMS = [
  { id: "home", href: "/", label: "Home" },
  { id: "search", href: "/search", label: "Search" },
  { id: "makers", href: "/studio", label: "For makers" },
] as const;

function activeFor(path: string): Active {
  if (path === "/") return "home";
  if (path.startsWith("/search")) return "search";
  if (["/signin", "/studio", "/reset-password", "/moderation"].some((p) => path.startsWith(p))) return "makers";
  return null;
}

function ItemIcon({ id, on, size }: { id: (typeof ITEMS)[number]["id"]; on: boolean; size?: number }) {
  if (id === "home") return <HomeIcon filled={on} size={size} />;
  if (id === "search") return <SearchIcon strokeWidth={on ? 2.6 : 1.8} size={size} />;
  return <UserIcon strokeWidth={on ? 2.4 : 1.8} size={size} />;
}

/** Home refreshes the feed when you're already on it; the others are plain links. */
function NavLink({ id, href, ...props }: { id: (typeof ITEMS)[number]["id"]; href: string } & Omit<ComponentProps<typeof Link>, "href">) {
  return id === "home" ? <HomeLink {...props} /> : <Link href={href} {...props} />;
}

/** Phone: Instagram-style bottom bar. Reads the pathname, so it renders inside <Suspense>. */
export function BottomNav() {
  return <BottomBar active={activeFor(usePathname())} />;
}
export function BottomNavFallback() {
  return <BottomBar active={null} />;
}

function BottomBar({ active }: { active: Active }) {
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <ul className="mx-auto flex h-14 max-w-[470px] items-stretch">
        {ITEMS.map((item) => {
          const on = active === item.id;
          return (
            <li key={item.id} className="flex-1">
              <NavLink
                id={item.id}
                href={item.href}
                aria-current={on ? "page" : undefined}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] ${on ? "font-semibold text-primary" : "text-ink-2"}`}
              >
                <ItemIcon id={item.id} on={on} />
                <span>{item.label}</span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Desktop: fixed left sidebar with the woven selvedge running down its edge. */
export function SideNav() {
  const path = usePathname();
  return <SideBar active={activeFor(path)} onHelp={path.startsWith("/help")} />;
}
export function SideNavFallback() {
  return <SideBar active={null} onHelp={false} />;
}

function SideBar({ active, onHelp }: { active: Active; onHelp: boolean }) {
  return (
    <nav aria-label="Main" className="fixed inset-y-0 left-0 z-30 hidden w-[244px] flex-col bg-surface pr-1.5 lg:flex">
      <span aria-hidden="true" className="selvedge-v absolute inset-y-0 right-0 w-1.5" />
      <HomeLink className="mx-3 mt-8 mb-8 rounded-lg px-3 py-2" aria-label="Fashionista home">
        <Logo />
      </HomeLink>
      <ul className="space-y-1 px-3">
        {ITEMS.map((item) => {
          const on = active === item.id;
          return (
            <li key={item.id}>
              <NavLink
                id={item.id}
                href={item.href}
                aria-current={on ? "page" : undefined}
                className={`flex h-12 items-center gap-4 rounded-xl px-3 text-[15px] hover:bg-canvas ${on ? "font-bold text-primary" : "text-ink"}`}
              >
                <ItemIcon id={item.id} on={on} size={26} />
                {item.label}
              </NavLink>
            </li>
          );
        })}
      </ul>
      <Link
        href="/help"
        aria-current={onHelp ? "page" : undefined}
        className={`mx-3 mt-auto flex h-12 items-center gap-4 rounded-xl px-3 text-[15px] hover:bg-canvas ${onHelp ? "font-bold text-primary" : "text-ink"}`}
      >
        <HelpIcon size={26} strokeWidth={onHelp ? 2.4 : 1.8} />
        Help &amp; support
      </Link>
      <p className="mt-4 px-6 pb-8 text-xs leading-relaxed text-muted">
        Looks from tailors, designers, embroiderers and pattern makers across Nigeria.
      </p>
    </nav>
  );
}
