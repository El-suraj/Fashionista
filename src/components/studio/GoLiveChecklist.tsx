import Link from "next/link";
import { hasPublicContact, type Me } from "@/lib/studio";
import { CheckIcon } from "@/components/ui/icons";

/**
 * What stands between a maker and a live post, in order. The publish endpoint
 * enforces the same rules; this just shows the way.
 */
export function GoLiveChecklist({ me }: { me: Me }) {
  const steps = [
    { done: !!me.profile, label: "Set up your maker page", href: "/studio/profile" },
    { done: hasPublicContact(me), label: "Add a way for shoppers to reach you", href: "/studio/profile#contacts" },
    { done: me.phoneVerified, label: "Verify your phone number (Tier 1)", href: "/studio/profile#verify" },
  ];
  const left = steps.filter((s) => !s.done).length;
  if (left === 0) return null;

  return (
    <section aria-labelledby="golive-h" className="overflow-hidden rounded-2xl bg-raised ring-1 ring-line">
      <div aria-hidden="true" className="selvedge h-1.5" />
      <div className="p-5 sm:p-6">
        <h2 id="golive-h" className="font-display text-xl font-bold text-ink">
          Before your posts can go live
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          {left === 1 ? "One step left." : `${left} steps left.`} You can create and save drafts now.
        </p>
        <ol className="mt-4 space-y-2">
          {steps.map((s, i) => (
            <li key={s.label}>
              {s.done ? (
                <div className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald text-white">
                    <CheckIcon size={15} />
                  </span>
                  <span className="line-through decoration-muted/60">{s.label}</span>
                </div>
              ) : (
                <Link
                  href={s.href}
                  className="flex items-center gap-3 rounded-xl bg-canvas px-3 py-2.5 text-sm font-semibold text-ink ring-1 ring-line hover:ring-primary"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-gold-soft text-gold-ink tabular-nums">{i + 1}</span>
                  <span className="flex-1">{s.label}</span>
                  <span aria-hidden="true" className="text-gold-ink">
                    Start
                  </span>
                </Link>
              )}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
