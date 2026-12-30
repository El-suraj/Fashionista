"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { bestSrc, formatPrice, SELLING_TYPE_LABEL, spacedPhone, timeAgoLong } from "@/lib/format";
import { firstError, type Me } from "@/lib/studio";
import type { PriceCovers, PriceKind, SellingType } from "@/lib/types";
import { TapeSpinner } from "@/components/brand/TapeLoader";
import { Column } from "@/components/layout/Column";
import { FormError } from "@/components/studio/fields";
import { StudioGate } from "@/components/studio/StudioGate";
import { CameraIcon } from "@/components/ui/icons";
import { toast } from "@/components/ui/toast";

// ---------------------------------------------------------------------------
// Shapes from /api/v1/moderation/*
// ---------------------------------------------------------------------------

type Reason = "spam" | "offensive" | "not_original" | "misleading" | "other";

interface Case {
  id: string;
  state: "open" | "restored" | "removed";
  openedAt: string;
  resolvedAt: string | null;
  decisionReason: string | null;
  ageHours: number;
  targetDueAt: string;
  limitDueAt: string;
  overdue: boolean;
  listing: {
    id: string;
    slug: string;
    heading: string | null;
    description: string | null;
    hiddenAt: string | null;
    sellingType: SellingType | null;
    city: string | null;
    price: { kind: PriceKind; amountMinor: number | null; currency: string; covers: PriceCovers } | null;
    photos: { id: string; alt: string | null; src: Record<string, string> }[];
    video: { src: string; poster: string } | null;
  };
  maker: { handle: string; displayName: string };
  reportReasons: Partial<Record<Reason, number>>;
  reportDetails: string[];
  reportCount: number;
}

interface ReportedSuggestion {
  id: string;
  body: string;
  createdAt: string;
  reportCount: number;
  lastReportAt: string | null;
  listing: { slug: string; heading: string | null };
  maker: { handle: string; displayName: string };
}

interface PhoneCheck {
  accountId: string;
  phone: string;
  requestedAt: string;
  expiresAt: string;
  email: string | null;
  maker: { handle: string; displayName: string } | null;
}

const REASON: Record<Reason, { label: string; tone: string }> = {
  not_original: { label: "Not their own work", tone: "bg-magenta-soft text-magenta-ink" },
  misleading: { label: "Misleading", tone: "bg-gold-soft text-gold-ink" },
  offensive: { label: "Offensive", tone: "bg-coral-soft text-coral-ink" },
  spam: { label: "Spam", tone: "bg-indigo-soft text-indigo-ink" },
  other: { label: "Other", tone: "bg-canvas text-ink-2 ring-1 ring-line" },
};

const TARGET_HOURS = 24;

// ---------------------------------------------------------------------------

/** Staff often use shared or borrowed devices: signing out is one tap from the desk. */
function StaffSignOut({ email }: { email: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex min-w-0 items-center gap-3">
      {email && (
        <span className="hidden min-w-0 truncate text-sm text-muted sm:block" title={email}>
          {email}
        </span>
      )}
      <Link
        href="/studio/profile"
        className="inline-flex h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold text-ink ring-1 ring-line hover:bg-canvas"
      >
        Account
      </Link>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await api("/auth/signout", { method: "POST", json: {} });
            toast("Signed out");
            router.replace("/signin");
          } catch {
            setBusy(false);
            toast("Couldn't sign you out. Check your connection and try again.");
          }
        }}
        className="inline-flex h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold text-ink ring-1 ring-line hover:bg-canvas disabled:opacity-50"
      >
        {busy ? "Signing out…" : "Sign out"}
      </button>
    </div>
  );
}

export function ReviewDesk() {
  return (
    <StudioGate>
      {(me) =>
        me.role === "moderator" ? (
          <Desk me={me} />
        ) : (
          <Column className="px-4 py-16 text-center">
            <h1 className="font-display text-[2rem] leading-tight font-bold text-ink">This area is for the Fashionista team</h1>
            <p className="mt-2 text-ink-2">Your account is a maker account.</p>
            <Link href="/studio" className="mt-6 inline-flex h-12 items-center rounded-xl bg-primary px-6 font-semibold text-on-primary">
              Go to your studio
            </Link>
          </Column>
        )
      }
    </StudioGate>
  );
}

function useItems<T>(path: string) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setError(null);
      setItems((await api<{ items: T[] }>(path)).items);
    } catch (e) {
      setError(firstError(e));
    }
  }, [path]);
  useEffect(() => {
    let alive = true;
    api<{ items: T[] }>(path)
      .then((r) => alive && setItems(r.items))
      .catch((e) => alive && setError(firstError(e)));
    return () => {
      alive = false;
    };
  }, [path]);
  return { items, setItems, error, reload };
}

type Tab = "posts" | "suggestions" | "phones" | "decided";

function Desk({ me }: { me: Me }) {
  const [tab, setTab] = useState<Tab>("posts");
  const cases = useItems<Case>("/moderation/cases?state=open");
  const suggestions = useItems<ReportedSuggestion>("/moderation/suggestions");
  const phones = useItems<PhoneCheck>("/moderation/phone-checks");
  const late = cases.items?.filter((c) => c.ageHours > TARGET_HOURS).length ?? 0;

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "posts", label: "Posts", count: cases.items?.length },
    { id: "suggestions", label: "Suggestions", count: suggestions.items?.length },
    { id: "phones", label: "Phones", count: phones.items?.length },
    { id: "decided", label: "Decided" },
  ];

  return (
    <Column size="wide" className="pb-16 lg:pt-8">
      <header className="px-4 pt-6 lg:px-6">
        <div className="flex items-center justify-between gap-3">
          <div aria-hidden="true" className="selvedge h-1.5 w-24 shrink-0 rounded-full" />
          <StaffSignOut email={me.email} />
        </div>
        <h1 className="mt-4 font-display text-[2.25rem] leading-tight font-bold text-ink">Review desk</h1>
        <p className="mt-1 max-w-xl text-[15px] text-ink-2">
          Posts and suggestions hidden by shopper reports, and makers waiting for a phone check. Aim to decide on reports within 24 hours; 78 hours is the limit.
        </p>
        {cases.items && (
          <p className="mt-3 text-sm text-ink-2" aria-live="polite">
            {cases.items.length === 0 ? (
              "No posts waiting."
            ) : (
              <>
                <strong className="text-ink tabular-nums">{cases.items.length}</strong> {cases.items.length === 1 ? "post" : "posts"} waiting
                {late > 0 && (
                  <>
                    , <strong className="text-gold-ink tabular-nums">{late}</strong> past the 24-hour target
                  </>
                )}
                .
              </>
            )}
          </p>
        )}
      </header>

      <div role="tablist" aria-label="Review desk" className="mt-6 flex overflow-x-auto border-b border-line px-4 lg:px-6">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`rtab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`rpanel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`relative flex h-12 flex-1 shrink-0 items-center justify-center gap-2 px-3 text-[15px] font-semibold whitespace-nowrap sm:flex-none sm:px-6 ${
              tab === t.id ? "text-ink" : "text-muted hover:text-ink-2"
            }`}
          >
            {t.label}
            {!!t.count && (
              <span className="min-w-6 rounded-full bg-primary px-1.5 text-xs leading-5 font-bold text-on-primary tabular-nums">{t.count}</span>
            )}
            {tab === t.id && <span aria-hidden="true" className="selvedge absolute inset-x-3 -bottom-px h-1 rounded-full" />}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`rpanel-${tab}`} aria-labelledby={`rtab-${tab}`} className="px-4 pt-6 lg:px-6">
        {tab === "posts" &&
          (cases.items ? (
            cases.items.length === 0 ? (
              <Empty title="All clear" text="No reported posts are waiting. New cases appear here when a post reaches 5 reports." />
            ) : (
              <ul className="space-y-6">
                {cases.items.map((c) => (
                  <li key={c.id}>
                    <CaseCard c={c} onResolved={() => cases.setItems((l) => l?.filter((x) => x.id !== c.id) ?? null)} />
                  </li>
                ))}
              </ul>
            )
          ) : (
            <Loading error={cases.error} onRetry={cases.reload} />
          ))}
        {tab === "suggestions" &&
          (suggestions.items ? (
            <SuggestionQueue items={suggestions.items} onDone={(id) => suggestions.setItems((l) => l?.filter((x) => x.id !== id) ?? null)} />
          ) : (
            <Loading error={suggestions.error} onRetry={suggestions.reload} />
          ))}
        {tab === "phones" &&
          (phones.items ? (
            <PhoneQueue items={phones.items} onDone={(id) => phones.setItems((l) => l?.filter((x) => x.accountId !== id) ?? null)} />
          ) : (
            <Loading error={phones.error} onRetry={phones.reload} />
          ))}
        {tab === "decided" && <Decided />}
      </div>
    </Column>
  );
}

function Loading({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  return error ? (
    <div className="rounded-2xl bg-coral-soft p-4 text-sm text-coral-ink">
      {error}{" "}
      <button type="button" onClick={onRetry} className="font-semibold underline">
        Try again
      </button>
    </div>
  ) : (
    <div className="flex justify-center py-16">
      <TapeSpinner label="Loading" />
    </div>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-3xl bg-raised px-6 py-14 text-center ring-1 ring-line">
      <p className="font-display text-2xl font-bold text-ink">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-ink-2">{text}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// A reported post
// ---------------------------------------------------------------------------

function timeLeft(c: Case) {
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString("en-NG", { weekday: "short", hour: "numeric", minute: "2-digit" });
  if (c.overdue) return { tone: "bg-coral-deep text-white", text: `Over the 78-hour limit` };
  if (c.ageHours > TARGET_HOURS) return { tone: "bg-gold text-on-primary", text: `Past target · limit ${fmt(c.limitDueAt)}` };
  return { tone: "bg-emerald text-white", text: `Review by ${fmt(c.targetDueAt)}` };
}

const PRESETS = {
  restore: ["Reviewed: this post follows the guidelines.", "The reports don't match what the post shows."],
  remove: [
    "The photos appear to be someone else's work.",
    "The price or description is misleading.",
    "This content isn't allowed on Fashionista.",
  ],
} as const;

function CaseCard({ c, onResolved }: { c: Case; onResolved: () => void }) {
  const [photo, setPhoto] = useState(0);
  const [outcome, setOutcome] = useState<"restore" | "remove" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noteId = useId();
  const due = timeLeft(c);
  const shown = c.listing.photos[photo];
  const reasons = (Object.entries(c.reportReasons) as [Reason, number][]).sort((a, b) => b[1] - a[1]);

  async function decide() {
    if (!outcome) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/moderation/cases/${c.id}/resolve`, { method: "POST", json: { outcome, reason } });
      toast(outcome === "restore" ? "Post restored. The maker has been told." : "Post removed. The maker has been told.");
      onResolved();
    } catch (e) {
      setError(e instanceof ApiError && e.fields ? Object.values(e.fields)[0] : firstError(e));
      setBusy(false);
    }
  }

  return (
    <article aria-labelledby={`case-${c.id}`} className="overflow-hidden rounded-3xl bg-raised ring-1 ring-line">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
        <p className="text-sm text-ink-2">
          Hidden {timeAgoLong(c.listing.hiddenAt ?? c.openedAt).toLowerCase()}
        </p>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${due.tone}`}>{due.text}</span>
      </div>

      <div className="grid gap-5 p-5 md:grid-cols-[280px_minmax(0,1fr)]">
        <div>
          <div className="aspect-[4/5] overflow-hidden rounded-2xl bg-canvas">
            {shown ? (
              // eslint-disable-next-line @next/next/no-img-element -- pre-sized CDN variant
              <img src={bestSrc(shown.src, 640)} alt={shown.alt ?? ""} className="size-full object-cover" />
            ) : (
              <div className="grid size-full place-items-center text-muted">
                <CameraIcon size={28} />
              </div>
            )}
          </div>
          {c.listing.photos.length > 1 && (
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {c.listing.photos.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  aria-label={`Show photo ${i + 1} of ${c.listing.photos.length}`}
                  aria-pressed={i === photo}
                  onClick={() => setPhoto(i)}
                  className={`size-14 shrink-0 overflow-hidden rounded-lg ring-2 ${i === photo ? "ring-primary" : "ring-transparent opacity-70 hover:opacity-100"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- thumbnail */}
                  <img src={bestSrc(p.src, 120)} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
          {c.listing.video && (
            <div className="mt-3">
              <p className="mb-1 text-sm font-semibold text-ink">Video on this post</p>
              {/* Staff watch the whole video: it's part of what shoppers saw. Nothing loads until play. */}
              <video
                src={c.listing.video.src}
                poster={c.listing.video.poster}
                controls
                muted
                playsInline
                preload="none"
                className="aspect-[4/5] w-full rounded-2xl bg-black object-contain"
              />
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          <div>
            <h2 id={`case-${c.id}`} className="font-display text-2xl leading-tight font-bold text-ink">
              {c.listing.heading || "Untitled post"}
            </h2>
            <p className="mt-1 text-sm text-ink-2">
              by{" "}
              <Link href={`/m/${c.maker.handle}`} className="font-semibold text-gold-ink hover:underline">
                {c.maker.displayName}
              </Link>
              {c.listing.city && <> · {c.listing.city}</>}
              {c.listing.sellingType && <> · {SELLING_TYPE_LABEL[c.listing.sellingType]}</>}
            </p>
            {c.listing.price && <p className="mt-2 font-semibold text-gold-ink tabular-nums">{formatPrice(c.listing.price)}</p>}
            {c.listing.description && <p className="mt-2 text-[15px] whitespace-pre-line text-ink-2">{c.listing.description}</p>}
          </div>

          <section aria-label="Reports" className="rounded-2xl bg-canvas p-4 ring-1 ring-line">
            <p className="text-sm font-semibold text-ink">
              {c.reportCount} {c.reportCount === 1 ? "report" : "reports"} from different shoppers
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {reasons.map(([r, n]) => (
                <li key={r} className={`rounded-full px-3 py-1 text-sm font-semibold ${REASON[r].tone}`}>
                  {REASON[r].label} <span className="tabular-nums opacity-80">×{n}</span>
                </li>
              ))}
            </ul>
            {c.reportDetails.length > 0 && (
              <ul className="mt-3 space-y-2 border-t border-line pt-3">
                {c.reportDetails.map((d, i) => (
                  <li key={i} className="text-sm text-ink-2">
                    &ldquo;{d}&rdquo;
                  </li>
                ))}
              </ul>
            )}
          </section>

          {outcome === null ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setOutcome("restore")} className="h-11 flex-1 rounded-xl bg-emerald px-5 font-semibold text-white hover:bg-emerald-2 sm:flex-none">
                Restore post
              </button>
              <button type="button" onClick={() => setOutcome("remove")} className="h-11 flex-1 rounded-xl bg-coral-deep px-5 font-semibold text-white hover:brightness-110 sm:flex-none">
                Remove post
              </button>
            </div>
          ) : (
            <form
              noValidate
              className={`space-y-3 rounded-2xl p-4 ring-1 ${outcome === "restore" ? "bg-emerald-soft ring-emerald/50" : "bg-coral-soft ring-coral-deep/60"}`}
              onSubmit={(e) => {
                e.preventDefault();
                decide();
              }}
            >
              <label htmlFor={noteId} className="block text-sm font-semibold text-ink">
                {outcome === "restore" ? "Note to the maker (sent with the restore)" : "Reason for removing (the maker sees this)"}
              </label>
              <div className="flex flex-wrap gap-2">
                {PRESETS[outcome].map((p) => (
                  <button key={p} type="button" onClick={() => setReason(p)} className="rounded-full bg-surface/70 px-3 py-1.5 text-left text-xs font-semibold text-ink-2 ring-1 ring-line hover:text-ink">
                    {p}
                  </button>
                ))}
              </div>
              <textarea
                id={noteId}
                rows={3}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-xl bg-surface px-3 py-2.5 text-[15px] text-ink ring-1 ring-line outline-none focus:ring-2 focus:ring-focus"
              />
              <FormError error={error} />
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={busy || reason.trim().length < 5}
                  className={`h-11 rounded-xl px-5 font-semibold text-white disabled:opacity-50 ${outcome === "restore" ? "bg-emerald hover:bg-emerald-2" : "bg-coral-deep hover:brightness-110"}`}
                >
                  {busy ? <TapeSpinner label="Saving decision" /> : outcome === "restore" ? "Restore post" : "Remove post"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setOutcome(null);
                    setError(null);
                  }}
                  className="h-11 rounded-xl px-4 font-semibold text-ink-2 hover:text-ink"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Suggestions hidden by reports
// ---------------------------------------------------------------------------

function SuggestionQueue({ items, onDone }: { items: ReportedSuggestion[]; onDone: (id: string) => void }) {
  const [busy, setBusy] = useState<string | null>(null);

  async function decide(id: string, state: "approved" | "rejected") {
    setBusy(id);
    try {
      await api(`/suggestions/${id}`, { method: "PATCH", json: { state } });
      toast(state === "approved" ? "Suggestion shown again" : "Suggestion removed for good");
      onDone(id);
    } catch (e) {
      toast(firstError(e));
    } finally {
      setBusy(null);
    }
  }

  if (items.length === 0) {
    return <Empty title="Nothing reported" text="Suggestions that 3 shoppers report are hidden and wait here for a decision." />;
  }
  return (
    <ul className="space-y-3">
      {items.map((s) => (
        <li key={s.id} className="rounded-2xl bg-raised p-5 ring-1 ring-line">
          <p className="text-[15px] text-ink">&ldquo;{s.body}&rdquo;</p>
          <p className="mt-2 text-xs text-muted">
            On{" "}
            <Link href={`/l/${s.listing.slug}`} className="font-semibold text-ink-2 hover:text-ink hover:underline">
              {s.listing.heading || "a post"}
            </Link>{" "}
            by {s.maker.displayName} · <span className="font-semibold text-coral-ink tabular-nums">{s.reportCount} reports</span>
            {s.lastReportAt && <> · last {timeAgoLong(s.lastReportAt).toLowerCase()}</>}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy === s.id}
              onClick={() => decide(s.id, "approved")}
              className="h-10 rounded-xl px-4 text-sm font-semibold text-emerald-ink ring-1 ring-emerald-ink/40 hover:bg-emerald-soft disabled:opacity-50"
            >
              Show again
            </button>
            <button
              type="button"
              disabled={busy === s.id}
              onClick={() => decide(s.id, "rejected")}
              className="h-10 rounded-xl bg-coral-deep px-4 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-50"
            >
              Remove for good
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// WhatsApp phone checks
// ---------------------------------------------------------------------------

function PhoneQueue({ items, onDone }: { items: PhoneCheck[]; onDone: (accountId: string) => void }) {
  if (items.length === 0) {
    return <Empty title="No phone checks waiting" text="When a maker asks to verify their phone on WhatsApp, their request waits here." />;
  }
  return (
    <div className="space-y-4">
      <p className="max-w-xl text-sm text-ink-2">
        Open Fashionista&rsquo;s WhatsApp. For each maker, find their message, check it came from the number shown here, then type the
        6-digit code it contains. If the number doesn&rsquo;t match, decline the check.
      </p>
      <ul className="space-y-3">
        {items.map((c) => (
          <li key={c.accountId}>
            <PhoneCheckCard c={c} onDone={() => onDone(c.accountId)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function PhoneCheckCard({ c, onDone }: { c: PhoneCheck; onDone: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"verify" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const codeId = useId();

  async function act(kind: "verify" | "decline") {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "verify") await api(`/moderation/phone-checks/${c.accountId}`, { method: "POST", json: { code } });
      else await api(`/moderation/phone-checks/${c.accountId}`, { method: "DELETE" });
      toast(kind === "verify" ? "Phone verified" : "Check declined. The maker can start again.");
      onDone();
    } catch (e) {
      setError(e instanceof ApiError && e.fields ? Object.values(e.fields)[0] : firstError(e));
      setBusy(null);
    }
  }

  return (
    <form
      noValidate
      className="rounded-2xl bg-raised p-5 ring-1 ring-line"
      onSubmit={(e) => {
        e.preventDefault();
        act("verify");
      }}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="font-display text-2xl font-bold text-ink tabular-nums">{spacedPhone(c.phone)}</p>
        <p className="text-xs text-muted">Asked {timeAgoLong(c.requestedAt).toLowerCase()}</p>
      </div>
      <p className="mt-1 min-w-0 text-sm break-words text-ink-2">
        {c.maker ? (
          <Link href={`/m/${c.maker.handle}`} className="font-semibold text-gold-ink hover:underline">
            {c.maker.displayName}
          </Link>
        ) : (
          "No maker page yet"
        )}
        {c.email && <> · {c.email}</>}
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor={codeId} className="block text-sm font-semibold text-ink">
            Code from their message
          </label>
          <input
            id={codeId}
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="mt-1 h-11 w-40 rounded-xl bg-surface px-3 text-center text-lg tracking-[0.3em] text-ink tabular-nums ring-1 ring-line outline-none focus:ring-2 focus:ring-focus"
          />
        </div>
        <button
          type="submit"
          disabled={busy !== null || code.length !== 6}
          className="h-11 rounded-xl bg-emerald px-5 font-semibold text-white hover:bg-emerald-2 disabled:opacity-50"
        >
          {busy === "verify" ? <TapeSpinner label="Verifying" /> : "Verify phone"}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => act("decline")}
          className="h-11 rounded-xl px-4 font-semibold text-coral-ink ring-1 ring-coral-ink/40 hover:bg-coral-soft disabled:opacity-50"
        >
          {busy === "decline" ? <TapeSpinner label="Declining" /> : "Decline"}
        </button>
      </div>
      <div className="mt-3">
        <FormError error={error} />
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

function Decided() {
  const [state, setState] = useState<"restored" | "removed">("removed");
  const { items, error, reload } = useItems<Case>(`/moderation/cases?state=${state}`);
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Which decisions" className="inline-flex rounded-xl bg-canvas p-1 ring-1 ring-line">
        {(["removed", "restored"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={state === v}
            onClick={() => setState(v)}
            className={`h-9 rounded-lg px-4 text-sm font-semibold ${state === v ? "bg-primary text-on-primary" : "text-ink-2 hover:text-ink"}`}
          >
            {v === "removed" ? "Removed" : "Restored"}
          </button>
        ))}
      </div>
      {!items ? (
        <Loading error={error} onRetry={reload} />
      ) : items.length === 0 ? (
        <Empty title={`Nothing ${state} yet`} text="Decisions appear here with the note the maker received." />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-raised ring-1 ring-line">
          {items.map((c) => (
            <li key={c.id} className="flex gap-4 p-4">
              <div className="size-16 shrink-0 overflow-hidden rounded-xl bg-canvas">
                {c.listing.photos[0] && (
                  // eslint-disable-next-line @next/next/no-img-element -- thumbnail
                  <img src={bestSrc(c.listing.photos[0].src, 160)} alt="" className="size-full object-cover" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">{c.listing.heading || "Untitled post"}</p>
                <p className="text-xs text-muted">
                  {c.maker.displayName} · {c.reportCount} reports · decided {c.resolvedAt ? timeAgoLong(c.resolvedAt).toLowerCase() : ""}
                </p>
                {c.decisionReason && <p className="mt-1 text-sm text-ink-2">&ldquo;{c.decisionReason}&rdquo;</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
