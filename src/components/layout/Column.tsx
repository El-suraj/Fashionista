import type { ReactNode } from "react";

/** Page widths: "feed" = one post column (Instagram's 470px); "wide" = profiles, search, post pages. */
export function Column({ size = "feed", className = "", children }: { size?: "feed" | "wide"; className?: string; children: ReactNode }) {
  return <div className={`mx-auto w-full ${size === "feed" ? "max-w-[470px]" : "max-w-[935px]"} ${className}`}>{children}</div>;
}
