"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { bestSrc, formatMoney, timeAgo, timeAgoLong } from "@/lib/format";
import {
  firstError,
  STATUS_LABEL,
  type Me,
  type OwnerListing,
} from "@/lib/studio";
import { TapeSpinner } from "@/components/brand/TapeLoader";
import { HangerMark } from "@/components/brand/Logo";
import { Column } from "@/components/layout/Column";
import { GoLiveChecklist } from "@/components/studio/GoLiveChecklist";
import { ProfileForm } from "@/components/studio/ProfileForm";
import { StudioGate } from "@/components/studio/StudioGate";
import { Avatar } from "@/components/ui/Avatar";
import { CameraIcon, HeartIcon } from "@/components/ui/icons";
import { toast } from "@/components/ui/toast";
import { Cover } from "@/components/maker/Cover";

export function StudioHome() {
  return (
    <StudioGate>
      {(me, refresh) =>
        me.profile ? (
          <Dashboard me={me} />
        ) : me.role === "moderator" ? (
          <StaffNote />
        ) : (
          <Setup me={me} onSaved={refresh} />
        )
      }
    </StudioGate>
  );
}

/** Staff accounts have no maker page; point them to their own tools. */
function StaffNote() {
  return (
    <Column className="px-4 py-16 text-center">
      <h1 className="font-display text-[2rem] leading-tight font-bold text-ink">
        You&rsquo;re signed in as staff
      </h1>
      <p className="mt-2 text-ink-2">
        Reported posts and suggestions wait for you on the review desk.
      </p>
      <Link
        href="/moderation"
        className="mt-6 inline-flex h-12 items-center rounded-xl bg-primary px-6 font-semibold text-on-primary hover:bg-primary-2"
      >
        Open the review desk
      </Link>
    </Column>
  );
}

// ---------------------------------------------------------------------------
// First visit: create the maker page
// ---------------------------------------------------------------------------

function Setup({ me, onSaved }: { me: Me; onSaved: () => Promise<void> }) {
  return (
    <Column className="pb-12 lg:pt-10">
      <div className="overflow-hidden lg:rounded-3xl lg:border lg:border-line">
        <div aria-hidden="true" className="selvedge h-3" />
        <div className="px-6 pt-8 pb-10">
          <HangerMark size={40} className="text-primary" />
          <h1 className="mt-4 font-display text-[2rem] leading-[1.1] font-bold text-ink">
            Set up your maker page
          </h1>
          <p className="mt-2 text-[15px] text-ink-2">
            This is what shoppers see. You can change any of it later.
          </p>
          <div className="mt-8">
            <ProfileForm
              me={me}
              submitLabel="Create my page"
              onSaved={async () => {
                toast("Your page is ready");
                await onSaved();
              }}
            />
          </div>
        </div>
      </div>
    </Column>
  );
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

type Tab = "posts" | "suggestions" | "notices";

function Dashboard({ me }: { me: Me }) {
  const p = me.profile!;
  const [tab, setTab] = useState<Tab>("posts");
  const logo = p.logoSrc
    ? {
        id: p.logoAssetId ?? "logo",
        alt: null,
        width: null,
        height: null,
        src: p.logoSrc,
      }
    : null;

  return (
    <Column size="wide" className="pb-12 lg:pt-8">
      <header>
        {/* <div aria-hidden="true" className="selvedge h-24 lg:rounded-t-3xl" /> */}
        <Cover
          banner={
            p.bannerSrc
              ? {
                  id: p.bannerAssetId ?? "banner",
                  alt: null,
                  width: null,
                  height: null,
                  src: p.bannerSrc,
                }
              : null
          }
          logo={logo}
          priority
          className="lg:rounded-t-3xl"
        />
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 px-4 lg:px-6">
          <div className="min-w-0">
            {/* relative: keeps the logo circle in front of the cover it overlaps */}
            <div className="relative -mt-12 inline-block rounded-full bg-surface p-1">
              <Avatar name={p.displayName} logo={logo} size={88} ring />
            </div>
            <p className="mt-3 text-sm font-semibold text-gold-ink">
              Your studio
            </p>
            <h1 className="truncate font-display text-[1.875rem] leading-tight font-bold text-ink">
              {p.displayName}
            </h1>
            <p className="text-sm text-ink-2">
              @{p.handle} · {p.city}
            </p>
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            <Link
              href={`/m/${p.handle}`}
              className="flex h-10 flex-1 items-center justify-center rounded-xl px-4 text-sm font-semibold text-ink ring-1 ring-line hover:bg-canvas sm:flex-none"
            >
              View my page
            </Link>
            <Link
              href="/studio/profile"
              className="flex h-10 flex-1 items-center justify-center rounded-xl px-4 text-sm font-semibold text-ink ring-1 ring-line hover:bg-canvas sm:flex-none"
            >
              Profile &amp; verification
            </Link>
          </div>
        </div>
      </header>

      <div className="mt-6 space-y-6 px-4 lg:px-6">
        <GoLiveChecklist me={me} />

        <div
          role="tablist"
          aria-label="Studio"
          className="flex border-b border-line"
        >
          {(
            [
              ["posts", "Posts"],
              ["suggestions", "Suggestions"],
              ["notices", "Notices"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              onClick={() => setTab(id)}
              className={`relative h-12 flex-1 text-[15px] font-semibold sm:flex-none sm:px-6 ${tab === id ? "text-ink" : "text-muted hover:text-ink-2"}`}
            >
              {label}
              {tab === id && (
                <span
                  aria-hidden="true"
                  className="selvedge absolute inset-x-3 -bottom-px h-1 rounded-full"
                />
              )}
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === "posts" && <PostsTab me={me} />}
          {tab === "suggestions" && <SuggestionsTab />}
          {tab === "notices" && <NoticesTab />}
        </div>
      </div>
    </Column>
  );
}

/** Fetch-once list with loading / error states. */
function useList<T>(path: string) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setItems((await api<{ items: T[] }>(path)).items);
      setError(null);
    } catch (e) {
      setError(firstError(e));
    }
  }, [path]);
  useEffect(() => {
    let alive = true;
    api<{ items: T[] }>(path)
      .then((r) => alive && (setItems(r.items), setError(null)))
      .catch((e) => alive && setError(firstError(e)));
    return () => {
      alive = false;
    };
  }, [path]);
  return { items, setItems, error, reload: load };
}

function ListState({
  error,
  onRetry,
}: {
  error: string | null;
  onRetry: () => void;
}) {
  return error ? (
    <div className="rounded-2xl bg-coral-soft p-4 text-sm text-coral-ink">
      {error}{" "}
      <button
        type="button"
        onClick={onRetry}
        className="font-semibold underline"
      >
        Try again
      </button>
    </div>
  ) : (
    <div className="flex justify-center py-12">
      <TapeSpinner label="Loading" />
    </div>
  );
}

// ---- Posts ------------------------------------------------------------------

function PostsTab({ me }: { me: Me }) {
  const router = useRouter();
  const { items, error, reload } = useList<OwnerListing>("/me/listings");
  const [creating, setCreating] = useState(false);

  async function newPost() {
    setCreating(true);
    try {
      const r = await api<{ id: string }>("/listings", {
        method: "POST",
        json: { city: me.profile?.city ?? null },
      });
      router.push(`/studio/posts/${r.id}`);
    } catch (e) {
      toast(firstError(e));
      setCreating(false);
    }
  }

  const newButton = (
    <button
      type="button"
      onClick={newPost}
      disabled={creating}
      className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 font-semibold text-on-primary hover:bg-primary-2 disabled:opacity-60"
    >
      {creating ? (
        <TapeSpinner label="Starting a draft" />
      ) : (
        <>
          <CameraIcon size={18} /> New post
        </>
      )}
    </button>
  );

  if (!items) return <ListState error={error} onRetry={reload} />;

  if (items.length === 0) {
    return (
      <div className="rounded-3xl bg-raised px-6 py-12 text-center ring-1 ring-line">
        <div
          aria-hidden="true"
          className="mx-auto grid size-16 place-items-center rounded-full bg-magenta-soft text-magenta-ink"
        >
          <CameraIcon size={28} />
        </div>
        <h2 className="mt-4 font-display text-2xl font-bold text-ink">
          Share your first look
        </h2>
        <p className="mx-auto mt-1 max-w-sm text-sm text-ink-2">
          Add up to 10 photos, a price and what the price covers. It stays a
          draft until you put it live.
        </p>
        <div className="mt-6">{newButton}</div>
      </div>
    );
  }

  const live = items.filter((l) => l.status === "published").length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">
          <span className="font-semibold text-ink tabular-nums">{live}</span>{" "}
          live ·{" "}
          <span className="font-semibold text-ink tabular-nums">
            {items.length - live}
          </span>{" "}
          not live
        </p>
        {newButton}
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items.map((l) => (
          <li key={l.id}>
            <PostTile l={l} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function PostTile({ l }: { l: OwnerListing }) {
  const cover = l.media.find((m) => m.state === "ready" && m.src);
  const status = STATUS_LABEL[l.status];
  const price =
    l.priceKind === "quote"
      ? "Price on request"
      : l.amountMinor != null
        ? `${l.priceKind === "starting" ? "From " : ""}${formatMoney(l.amountMinor, l.currency)}`
        : "No price yet";
  return (
    <Link
      href={`/studio/posts/${l.id}`}
      className="group block overflow-hidden rounded-2xl bg-raised ring-1 ring-line hover:ring-primary focus-visible:ring-2"
    >
      <div className="relative aspect-square bg-canvas">
        {cover?.src ? (
          // eslint-disable-next-line @next/next/no-img-element -- pre-sized CDN variant
          <img
            src={bestSrc(cover.src, 480)}
            alt=""
            className="size-full object-cover"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="grid size-full place-items-center text-muted">
            <CameraIcon size={28} />
          </div>
        )}
        <span
          className={`absolute top-2 left-2 rounded-full px-2.5 py-1 text-xs font-semibold shadow-sm ${status.solid}`}
        >
          {status.label}
        </span>
        {l.media.length > 1 && (
          <span className="absolute top-2 right-2 rounded-full bg-surface/80 px-2 py-0.5 text-xs font-semibold text-ink tabular-nums">
            {l.media.length}
          </span>
        )}
      </div>
      <div className="space-y-0.5 p-3">
        <p className="truncate text-sm font-semibold text-ink">
          {l.heading || "Untitled draft"}
        </p>
        <p className="truncate text-sm text-gold-ink tabular-nums">{price}</p>
        <p className="flex items-center gap-1 text-xs text-muted">
          {l.status === "published" && (
            <>
              <HeartIcon size={12} />{" "}
              <span className="tabular-nums">{l.likeCount}</span> ·
            </>
          )}{" "}
          Edited {timeAgo(l.updatedAt)}
        </p>
      </div>
    </Link>
  );
}

// ---- Suggestions -------------------------------------------------------------

type SuggestionRow = {
  id: string;
  body: string;
  state: string;
  createdAt: string;
  listing: { id: string; slug: string; heading: string | null };
};

function SuggestionsTab() {
  const [view, setView] = useState<"approved" | "hidden">("approved");
  const { items, setItems, error, reload } = useList<SuggestionRow>(
    `/me/suggestions?state=${view}`,
  );
  const [busy, setBusy] = useState<string | null>(null);

  async function decide(id: string, state: "hidden" | "approved") {
    setBusy(id);
    try {
      await api(`/suggestions/${id}`, { method: "PATCH", json: { state } });
      setItems((list) => list?.filter((s) => s.id !== id) ?? null);
      toast(
        state === "hidden" ? "Suggestion hidden" : "Suggestion shown again",
      );
    } catch (e) {
      toast(firstError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-md text-sm text-ink-2">
          Suggestions from shoppers appear on your posts straight away. Hide any
          you don&rsquo;t want shown.
        </p>
        <div
          role="group"
          aria-label="Which suggestions"
          className="flex rounded-xl bg-canvas p-1 ring-1 ring-line"
        >
          {(["approved", "hidden"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`h-9 rounded-lg px-4 text-sm font-semibold ${view === v ? "bg-primary text-on-primary" : "text-ink-2 hover:text-ink"}`}
            >
              {v === "approved" ? "Showing" : "Hidden"}
            </button>
          ))}
        </div>
      </div>

      {!items ? (
        <ListState error={error} onRetry={reload} />
      ) : items.length === 0 ? (
        <p className="rounded-2xl bg-raised px-5 py-10 text-center text-sm text-ink-2 ring-1 ring-line">
          {view === "approved"
            ? "No suggestions yet. They’ll show here when shoppers comment on your posts."
            : "Nothing hidden."}
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((s) => (
            <li
              key={s.id}
              className="rounded-2xl bg-raised p-4 ring-1 ring-line"
            >
              <p className="text-[15px] text-ink">&ldquo;{s.body}&rdquo;</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 text-xs text-muted">
                  On{" "}
                  <Link
                    href={`/l/${s.listing.slug}`}
                    className="font-semibold text-ink-2 hover:text-ink hover:underline"
                  >
                    {s.listing.heading || "your post"}
                  </Link>{" "}
                  · {timeAgoLong(s.createdAt)}
                </p>
                <button
                  type="button"
                  disabled={busy === s.id}
                  onClick={() =>
                    decide(s.id, view === "approved" ? "hidden" : "approved")
                  }
                  className={`h-9 rounded-lg px-3 text-sm font-semibold disabled:opacity-50 ${
                    view === "approved"
                      ? "text-coral-ink ring-1 ring-coral-ink/40 hover:bg-coral-soft"
                      : "text-emerald-ink ring-1 ring-emerald-ink/40 hover:bg-emerald-soft"
                  }`}
                >
                  {view === "approved" ? "Hide" : "Show again"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---- Notices ----------------------------------------------------------------

type Notice = {
  id: string;
  kind: "listing_hidden" | "listing_restored" | "listing_removed";
  message: string;
  listingId: string | null;
  createdAt: string;
  read: boolean;
};

const NOTICE_TONE: Record<Notice["kind"], string> = {
  listing_hidden: "bg-gold",
  listing_restored: "bg-emerald",
  listing_removed: "bg-coral",
};

function NoticesTab() {
  const { items, setItems, error, reload } = useList<Notice>("/me/notices");

  async function markRead(id: string) {
    setItems(
      (list) =>
        list?.map((n) => (n.id === id ? { ...n, read: true } : n)) ?? null,
    );
    await api(`/me/notices/${id}/read`, { method: "POST", json: {} }).catch(
      () => {},
    );
  }

  if (!items) return <ListState error={error} onRetry={reload} />;
  if (items.length === 0) {
    return (
      <p className="rounded-2xl bg-raised px-5 py-10 text-center text-sm text-ink-2 ring-1 ring-line">
        No notices. If a post is reviewed by our team, you&rsquo;ll hear about
        it here.
      </p>
    );
  }
  return (
    <ul className="space-y-3">
      {items.map((n) => (
        <li
          key={n.id}
          className={`flex gap-3 rounded-2xl p-4 ring-1 ${n.read ? "bg-surface ring-line" : "bg-raised ring-line"}`}
        >
          <span
            aria-hidden="true"
            className={`mt-1.5 size-2.5 shrink-0 rounded-full ${n.read ? "bg-line" : NOTICE_TONE[n.kind]}`}
          />
          <div className="min-w-0 flex-1">
            <p
              className={`text-[15px] ${n.read ? "text-ink-2" : "font-semibold text-ink"}`}
            >
              {n.message}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted">
              <span>{timeAgoLong(n.createdAt)}</span>
              {n.listingId && (
                <Link
                  href={`/studio/posts/${n.listingId}`}
                  className="font-semibold text-gold-ink hover:underline"
                >
                  Open post
                </Link>
              )}
              {!n.read && (
                <button
                  type="button"
                  onClick={() => markRead(n.id)}
                  className="font-semibold text-ink-2 hover:text-ink"
                >
                  Mark as read
                </button>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
