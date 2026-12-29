"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { HomeLink } from "./HomeLink";

/** Phone home header: wordmark, an action, and the woven selvedge edge. Desktop uses the sidebar. */
export function HomeHeader({ right }: { right?: ReactNode }) {
  return (
    <header className="lg:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        <HomeLink aria-label="Fashionista home">
          <Logo />
        </HomeLink>
        {right}
      </div>
      <div aria-hidden="true" className="selvedge h-1" />
    </header>
  );
}

/** Sub-page header: back, centred title. Back returns to where you came from when possible. */
export function BackHeader({ title }: { title: string }) {
  const router = useRouter();
  return (
    <header className="sticky top-0 z-20 grid h-12 grid-cols-[3rem_1fr_3rem] items-center border-b border-line bg-surface/95 backdrop-blur">
      <button
        type="button"
        aria-label="Back"
        className="grid size-11 place-items-center rounded-full hover:bg-canvas"
        onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}
      >
        <ChevronLeftIcon size={26} />
      </button>
      <h1 className="truncate text-center text-base font-semibold text-ink">{title}</h1>
      <span />
    </header>
  );
}
