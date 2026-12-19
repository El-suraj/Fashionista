"use client";

import { useSearchParams } from "next/navigation";

/** Shown when an email link opened here but couldn't finish signing in (often: another browser). */
export function LinkNotice() {
  if (useSearchParams().get("notice") !== "link") return null;
  return (
    <p role="status" className="mb-5 rounded-xl bg-indigo-soft px-3 py-2.5 text-sm text-indigo-ink">
      Your email link opened. Sign in below to carry on. If you were resetting your password, request a new link from this
      device.
    </p>
  );
}
