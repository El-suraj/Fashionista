"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { TapeLoader } from "@/components/brand/TapeLoader";
import { useMe, type Me } from "@/lib/studio";

/**
 * Studio pages need a signed-in maker. Guests go to sign-in and come back here.
 * The API checks every request anyway; this only decides what to show.
 */
export function StudioGate({ children }: { children: (me: Me, refresh: () => Promise<void>) => ReactNode }) {
  const { me, refresh } = useMe();
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    if (me === null) router.replace(`/signin?next=${encodeURIComponent(path)}`);
  }, [me, path, router]);

  if (!me) return <StudioLoading label={me === null ? "Taking you to sign in" : "Opening your studio"} />;
  return <>{children(me, refresh)}</>;
}

export function StudioLoading({ label = "Opening your studio" }: { label?: string }) {
  return (
    <div className="grid min-h-[60dvh] place-items-center">
      <TapeLoader label={label} delayMs={0} />
    </div>
  );
}

/** Section card used across the studio: a woven top edge marks each piece of work. */
export function Panel({ title, note, children, id }: { title: string; note?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-h` : undefined} className="overflow-hidden rounded-2xl bg-raised ring-1 ring-line">
      <div className="px-5 pt-5 pb-6 sm:px-6">
        <h2 id={id ? `${id}-h` : undefined} className="font-display text-xl font-bold text-ink">
          {title}
        </h2>
        {note && <p className="mt-1 text-sm text-ink-2">{note}</p>}
        <div className="mt-5">{children}</div>
      </div>
    </section>
  );
}
