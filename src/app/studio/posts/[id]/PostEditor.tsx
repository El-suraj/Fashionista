"use client";

import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { bestSrc, clock, PRICE_COVERS_TITLE } from "@/lib/format";
import {
  ACCEPT,
  checkFile,
  checkVideo,
  firstError,
  STATUS_LABEL,
  uploadImage,
  uploadVideo,
  VIDEO_ACCEPT,
  waitForAsset,
  type Me,
  type OwnerListing,
  type OwnerMedia,
} from "@/lib/studio";
import type { PriceCovers } from "@/lib/types";
import { ScissorsProgress } from "@/components/brand/ScissorsProgress";
import { TapeSpinner } from "@/components/brand/TapeLoader";
import { Column } from "@/components/layout/Column";
import { CATEGORY_STYLE } from "@/components/post/CategoryChips";
import { DesignCredit } from "@/components/studio/DesignCredit";
import { ChipPicker, ChoiceCards, Field, FormError, inputClass, PrimaryButton, QuietButton, TextField } from "@/components/studio/fields";
import { StudioGate, StudioLoading } from "@/components/studio/StudioGate";
import { CameraIcon, ChevronLeftIcon, CloseIcon, PlayIcon, VideoIcon } from "@/components/ui/icons";
import { toast } from "@/components/ui/toast";

const MAX_PHOTOS = 10;

export function PostEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <StudioGate>{(me) => <Loader id={id} me={me} />}</StudioGate>;
}

function Loader({ id, me }: { id: string; me: Me }) {
  const [listing, setListing] = useState<OwnerListing | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api<OwnerListing>(`/me/listings/${id}`)
      .then((l) => alive && setListing(l))
      .catch((e) => alive && setError(firstError(e)));
    return () => {
      alive = false;
    };
  }, [id]);

  if (error) {
    return (
      <Column className="px-4 py-16 text-center">
        <p className="font-display text-2xl font-bold text-ink">We can&rsquo;t open this post</p>
        <p className="mt-2 text-sm text-ink-2">{error}</p>
        <Link href="/studio" className="mt-6 inline-flex h-11 items-center rounded-xl bg-primary px-5 font-semibold text-on-primary">
          Back to your studio
        </Link>
      </Column>
    );
  }
  if (!listing) return <StudioLoading label="Opening your post" />;
  return <Editor initial={listing} me={me} />;
}

// ---------------------------------------------------------------------------

type Form = {
  heading: string;
  description: string;
  sellingType: OwnerListing["sellingType"];
  priceKind: OwnerListing["priceKind"];
  amount: string; // naira, as typed
  priceCovers: OwnerListing["priceCovers"];
  city: string;
  tags: OwnerListing["tags"];
  designId: string | null;
};

const toForm = (l: OwnerListing): Form => ({
  heading: l.heading ?? "",
  description: l.description ?? "",
  sellingType: l.sellingType,
  priceKind: l.priceKind,
  amount: l.amountMinor != null ? (l.amountMinor / 100).toLocaleString("en-NG") : "",
  priceCovers: l.priceCovers,
  city: l.city ?? "",
  tags: l.tags,
  designId: l.designId,
});

function toPayload(f: Form) {
  const naira = Number(f.amount.replace(/[,\s₦]/g, ""));
  return {
    heading: f.heading.trim() || null,
    description: f.description.trim() || null,
    sellingType: f.sellingType,
    priceKind: f.priceKind,
    amountMinor: f.priceKind === "quote" || f.amount.trim() === "" || !Number.isFinite(naira) ? null : Math.round(naira * 100),
    priceCovers: f.priceCovers,
    city: f.city.trim() || null,
    tags: f.tags,
    designId: f.designId,
  };
}

const PUBLISH_HELP: Record<string, { href: string; label: string }> = {
  phone: { href: "/studio/profile#verify", label: "Verify your phone" },
  contact: { href: "/studio/profile#contacts", label: "Add a contact" },
};

function Editor({ initial, me }: { initial: OwnerListing; me: Me }) {
  const [listing, setListing] = useState(initial);
  const [form, setForm] = useState<Form>(() => toForm(initial));
  const [saved, setSaved] = useState<Form>(() => toForm(initial));
  const [busy, setBusy] = useState<null | "save" | "publish" | "unpublish">(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [stale, setStale] = useState(false);

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const locked = listing.status === "hidden_for_review" || listing.status === "removed";
  const live = listing.status === "published";
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function save(): Promise<boolean> {
    const res = await fetch(`/api/v1/listings/${listing.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "If-Match": `"${listing.version}"` },
      body: JSON.stringify(toPayload(form)),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const e = body?.error;
      if (res.status === 412) setStale(true);
      throw new ApiError(res.status, e?.code ?? "error", e?.message ?? "Something went wrong.", e?.fields);
    }
    setListing((l) => ({ ...l, version: body.version, status: body.status }));
    setSaved(form);
    return true;
  }

  async function act(kind: "save" | "publish" | "unpublish") {
    setBusy(kind);
    setError(null);
    setFields({});
    try {
      if (kind === "save") {
        await save();
        toast(live ? "Changes saved" : "Draft saved");
      } else if (kind === "publish") {
        if (dirty) await save();
        const r = await api<{ status: OwnerListing["status"]; version: number }>(`/listings/${listing.id}/publish`, { method: "POST", json: {} });
        setListing((l) => ({ ...l, status: r.status, version: r.version }));
        toast("Your post is live");
      } else {
        const r = await api<{ status: OwnerListing["status"]; version: number }>(`/listings/${listing.id}/unpublish`, { method: "POST", json: {} });
        setListing((l) => ({ ...l, status: r.status, version: r.version }));
        toast("Taken offline. It's a draft again.");
      }
    } catch (e) {
      if (e instanceof ApiError && e.fields) {
        setFields(e.fields);
        setError(e.message);
      } else setError(firstError(e));
    } finally {
      setBusy(null);
    }
  }

  const status = STATUS_LABEL[listing.status];
  const blockers = Object.keys(fields).filter((k) => PUBLISH_HELP[k]);

  return (
    <Column size="wide" className="pb-36 lg:pt-6">
      <header className="flex items-center gap-3 px-4 py-3 lg:px-6">
        <Link href="/studio" aria-label="Back to your studio" className="grid size-10 place-items-center rounded-full text-ink hover:bg-raised">
          <ChevronLeftIcon size={24} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-2xl font-bold text-ink">{listing.heading || (live ? "Your post" : "New post")}</h1>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${status.tone}`}>{status.label}</span>
      </header>

      {locked && (
        <p role="status" className="mx-4 mb-4 rounded-2xl bg-gold-soft p-4 text-sm text-gold-ink lg:mx-6">
          {listing.status === "removed"
            ? "This post was removed after review and can't be edited."
            : "This post is being reviewed by our team. You can't edit it until the review is finished. Check your notices for updates."}
        </p>
      )}
      {stale && (
        <p role="alert" className="mx-4 mb-4 rounded-2xl bg-coral-soft p-4 text-sm text-coral-ink lg:mx-6">
          This post was changed in another tab or device.{" "}
          <button type="button" onClick={() => location.reload()} className="font-semibold underline">
            Reload the latest version
          </button>
        </p>
      )}

      {/* grid-cols-1 = minmax(0, 1fr): without it the phone column grows to its widest content
          (two photo tiles with their inputs) and the page scrolls sideways on 320-360px screens. */}
      <div className="grid grid-cols-1 gap-6 px-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:px-6">
        <section aria-labelledby="photos-h" className="rounded-2xl bg-raised p-5 ring-1 ring-line lg:self-start">
          <Photos listingId={listing.id} initial={initial.media} locked={locked} error={fields.photos ?? fields.video} />
        </section>

        <section aria-labelledby="details-h" className="space-y-6 rounded-2xl bg-raised p-5 ring-1 ring-line">
          <h2 id="details-h" className="font-display text-xl font-bold text-ink">
            Details
          </h2>
          <fieldset disabled={locked} className="space-y-6 disabled:opacity-60">
            <TextField label="Title" maxLength={80} placeholder="Emerald lace iro and buba" value={form.heading} onChange={(e) => set("heading", e.target.value)} error={fields.heading} optional />
            <Field label="Description" optional hint={`${form.description.length}/256`} error={fields.description}>
              {({ id, describedBy, invalid }) => (
                <textarea
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  rows={4}
                  maxLength={256}
                  placeholder="Fabric, sizes, how long it takes…"
                  value={form.description}
                  onChange={(e) => set("description", e.target.value)}
                  className={`${inputClass} h-auto py-3`}
                />
              )}
            </Field>
            <ChoiceCards
              label="Is it ready-made or made to order?"
              value={form.sellingType}
              onChange={(v) => set("sellingType", v)}
              options={[
                { value: "ready_made", label: "Ready-made", note: "Already sewn, ready to buy" },
                { value: "made_to_order", label: "Made to order", note: "Sewn to the shopper's measurements" },
              ]}
            />
            <ChoiceCards
              label="Price"
              value={form.priceKind}
              onChange={(v) => set("priceKind", v)}
              error={fields.priceKind}
              options={[
                { value: "fixed", label: "Fixed price" },
                { value: "starting", label: "Starting price", note: "Shown as “From ₦…”" },
                { value: "quote", label: "Price on request", note: "Shoppers ask you" },
              ]}
            />
            {form.priceKind && form.priceKind !== "quote" && (
              <Field label={form.priceKind === "starting" ? "Starting price (₦)" : "Price (₦)"} error={fields.amountMinor}>
                {({ id, describedBy, invalid }) => (
                  <div className="relative">
                    <span aria-hidden="true" className="absolute inset-y-0 left-3 grid place-items-center text-ink-2">
                      ₦
                    </span>
                    <input
                      id={id}
                      inputMode="decimal"
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      placeholder="45,000"
                      value={form.amount}
                      onChange={(e) => set("amount", e.target.value.replace(/[^\d.,]/g, ""))}
                      className={`${inputClass} pl-8 tabular-nums`}
                    />
                  </div>
                )}
              </Field>
            )}
            <ChoiceCards<PriceCovers>
              label="What does the price cover?"
              value={form.priceCovers}
              onChange={(v) => set("priceCovers", v)}
              error={fields.priceCovers}
              options={(Object.keys(PRICE_COVERS_TITLE) as PriceCovers[]).map((k) => ({ value: k, label: PRICE_COVERS_TITLE[k] }))}
            />
            <TextField label="City" value={form.city} onChange={(e) => set("city", e.target.value)} error={fields.city} placeholder={me.profile?.city} />
            <ChipPicker
              label="Also shows under"
              hint="Optional. Helps shoppers who filter by these."
              options={[
                { value: "embroidery" as const, label: CATEGORY_STYLE.embroidery.label, tone: CATEGORY_STYLE.embroidery.solid },
                { value: "sewing_patterns" as const, label: CATEGORY_STYLE.sewing_patterns.label, tone: CATEGORY_STYLE.sewing_patterns.solid },
              ]}
              value={form.tags}
              onChange={(v) => set("tags", v)}
            />
            <DesignCredit
              value={form.designId}
              onChange={(v) => set("designId", v)}
              ownHandle={me.profile?.handle ?? null}
              disabled={locked}
              error={fields.designId}
            />
          </fieldset>
        </section>
      </div>

      {/* Action bar: sits above the phone nav, inline at the end on desktop. */}
      {!locked && (
        <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-surface/95 backdrop-blur lg:bottom-0 lg:left-[244px]">
          <div className="mx-auto max-w-[935px] space-y-2 px-4 py-3 lg:px-6">
            {(error || blockers.length > 0) && (
              <div className="space-y-2">
                <FormError error={error} />
                {blockers.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {blockers.map((k) => (
                      <Link key={k} href={PUBLISH_HELP[k].href} className="rounded-full bg-gold-soft px-3 py-1.5 text-sm font-semibold text-gold-ink">
                        {PUBLISH_HELP[k].label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="flex items-center gap-2">
              <p className="hidden flex-1 text-sm text-muted sm:block">{dirty ? "Unsaved changes" : live ? "Live on Fashionista" : "Saved as a draft"}</p>
              {live && (
                <Link href={`/l/${listing.slug}`} className="hidden h-11 items-center rounded-xl px-4 text-sm font-semibold text-ink-2 hover:text-ink sm:inline-flex">
                  View post
                </Link>
              )}
              <QuietButton type="button" disabled={!!busy || !dirty} onClick={() => act("save")} className="flex-1 sm:flex-none">
                {busy === "save" ? <TapeSpinner label="Saving" /> : live ? "Save changes" : "Save draft"}
              </QuietButton>
              {live ? (
                <QuietButton type="button" disabled={!!busy} onClick={() => act("unpublish")} className="flex-1 text-coral-ink sm:flex-none">
                  {busy === "unpublish" ? <TapeSpinner label="Taking offline" /> : "Take offline"}
                </QuietButton>
              ) : (
                <PrimaryButton type="button" busy={!!busy} onClick={() => act("publish")} className="h-11 flex-1 sm:flex-none">
                  {busy === "publish" ? <TapeSpinner label="Putting it live" /> : "Put it live"}
                </PrimaryButton>
              )}
            </div>
          </div>
        </div>
      )}
    </Column>
  );
}

// ---------------------------------------------------------------------------
// Photos and the video: upload with real progress, wait for processing, reorder, alt text, delete.
// ---------------------------------------------------------------------------

type Uploading = { key: string; name: string; progress: number; phase: "upload" | "process"; kind: "image" | "video"; error?: string };

function Photos({ listingId, initial, locked, error }: { listingId: string; initial: OwnerMedia[]; locked: boolean; error?: string }) {
  const [media, setMedia] = useState<OwnerMedia[]>(() => [...initial].sort((a, b) => a.sortOrder - b.sortOrder));
  const [queue, setQueue] = useState<Uploading[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const photoCount = media.filter((m) => m.kind === "image").length;
  const room = MAX_PHOTOS - photoCount - queue.filter((q) => q.kind === "image" && !q.error).length;
  const firstPhoto = media.findIndex((m) => m.kind === "image");
  const canAddVideo =
    !locked &&
    !media.some((m) => m.kind === "video" && m.state !== "failed") &&
    !queue.some((q) => q.kind === "video" && !q.error);

  async function reload() {
    const l = await api<OwnerListing>(`/me/listings/${listingId}`);
    setMedia([...l.media].sort((a, b) => a.sortOrder - b.sortOrder));
  }

  // Keep checking media that's still being prepared: photos take seconds, a video a few minutes.
  const working = media.some((m) => m.state === "pending" || m.state === "processing");
  const photosWorking = media.some((m) => m.kind === "image" && (m.state === "pending" || m.state === "processing"));
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => reload().catch(() => {}), photosWorking ? 3000 : 8000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload is stable in effect
  }, [working, photosWorking]);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files];
    const problems: string[] = [];
    if (list.length > room) problems.push(`Only ${room} more photo${room === 1 ? "" : "s"} fit (10 per post).`);
    const accepted = list.slice(0, Math.max(0, room)).filter((f) => {
      const bad = checkFile(f);
      if (bad) problems.push(bad);
      return !bad;
    });
    setNote(problems.join(" ") || null);
    if (input.current) input.current.value = "";

    const items = accepted.map((f) => ({ file: f, key: `${f.name}-${f.size}-${Math.random()}` }));
    setQueue((q) => [...q, ...items.map(({ file, key }) => ({ key, name: file.name, progress: 0, phase: "upload" as const, kind: "image" as const }))]);
    for (const { file, key } of items) {
      const patch = (p: Partial<Uploading>) => setQueue((q) => q.map((u) => (u.key === key ? { ...u, ...p } : u)));
      try {
        const assetId = await uploadImage(file, { purpose: "listing", listingId }, (progress) => patch({ progress }));
        patch({ phase: "process" });
        await reload();
        setQueue((q) => q.filter((u) => u.key !== key));
        void waitForAsset(assetId).then(reload).catch(() => {});
      } catch (e) {
        patch({ error: firstError(e) });
      }
    }
  }

  async function addVideo(files: FileList | null) {
    const file = files?.[0];
    if (videoInput.current) videoInput.current.value = "";
    if (!file) return;
    const key = `${file.name}-${file.size}-${Math.random()}`;
    const patch = (p: Partial<Uploading>) => setQueue((q) => q.map((u) => (u.key === key ? { ...u, ...p } : u)));
    setNote(null);
    setQueue((q) => [...q, { key, name: file.name, progress: 0, phase: "upload", kind: "video" }]);
    const checked = await checkVideo(file);
    if (checked.problem || !checked.type) {
      patch({ error: checked.problem ?? "Use an MP4, MOV or WebM video." });
      return;
    }
    try {
      await uploadVideo(file, listingId, { type: checked.type, duration: checked.duration }, (progress) => patch({ progress }));
      await reload();
      setQueue((q) => q.filter((u) => u.key !== key));
    } catch (e) {
      patch({ error: firstError(e) });
    }
  }

  async function remove(m: OwnerMedia) {
    try {
      await api(`/media/${m.id}`, { method: "DELETE" });
      setMedia((list) => list.filter((x) => x.id !== m.id));
      toast(m.kind === "video" ? "Video removed" : "Photo removed");
    } catch (e) {
      toast(firstError(e));
    }
  }

  async function move(index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= media.length) return;
    const next = [...media];
    [next[index], next[j]] = [next[j], next[index]];
    const ordered = next.map((m, i) => ({ ...m, sortOrder: i }));
    setMedia(ordered);
    try {
      await Promise.all(
        [ordered[index], ordered[j]].map((m) => api(`/media/${m.id}`, { method: "PATCH", json: { sortOrder: m.sortOrder } })),
      );
    } catch (e) {
      toast(firstError(e));
      reload().catch(() => {});
    }
  }

  async function saveAlt(m: OwnerMedia, altText: string) {
    if ((m.altText ?? "") === altText) return;
    try {
      await api(`/media/${m.id}`, { method: "PATCH", json: { altText: altText || null } });
      setMedia((list) => list.map((x) => (x.id === m.id ? { ...x, altText } : x)));
    } catch (e) {
      toast(firstError(e));
    }
  }

  async function retry(m: OwnerMedia) {
    try {
      const r = await api<{ state: OwnerMedia["state"] }>(`/media/${m.id}/retry`, { method: "POST", json: {} });
      if (m.kind === "video" && r.state === "pending") {
        // The original is gone (uploads are kept for a day): the maker has to choose the file again.
        await api(`/media/${m.id}`, { method: "DELETE" });
        toast("Choose the video again: the upload is no longer there.");
      }
      await reload();
    } catch (e) {
      toast(firstError(e));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h2 id="photos-h" className="font-display text-xl font-bold text-ink">
          Photos & video
        </h2>
        <p className="text-sm text-muted tabular-nums">{photoCount}/10 photos</p>
      </div>
      <p className="text-sm text-ink-2">
        The first photo is the cover. Clear, well-lit photos get more enquiries. You can add one video of up to a minute:
        it plays when someone taps it.
      </p>

      {media.length === 0 && queue.length === 0 ? (
        <button
          type="button"
          disabled={locked}
          onClick={() => input.current?.click()}
          className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-line bg-canvas text-ink-2 hover:border-primary hover:text-ink disabled:opacity-50"
        >
          <span className="grid size-14 place-items-center rounded-full bg-magenta-soft text-magenta-ink">
            <CameraIcon size={26} />
          </span>
          <span className="font-semibold">Add photos</span>
          <span className="text-xs text-muted">JPEG, PNG or WebP · up to 10 MB each</span>
        </button>
      ) : (
        <ol className="grid grid-cols-2 gap-3">
          {media.map((m, i) => (
            <li key={m.id} className="overflow-hidden rounded-xl bg-canvas ring-1 ring-line">
              <div className="relative aspect-[4/5]">
                {m.kind === "video" && m.state === "ready" && m.video ? (
                  <VideoPreview src={m.video.src} poster={m.video.poster} seconds={m.durationSeconds} />
                ) : m.state === "ready" && m.src ? (
                  // eslint-disable-next-line @next/next/no-img-element -- pre-sized CDN variant
                  <img src={bestSrc(m.src, 480)} alt={m.altText ?? ""} className="size-full object-cover" />
                ) : m.state === "failed" ? (
                  <div className="flex size-full flex-col items-center justify-center gap-2 p-3 text-center">
                    <p className="text-xs text-coral-ink">
                      {m.failureReason ?? (m.kind === "video" ? "This video couldn't be prepared." : "This photo couldn't be prepared.")}
                    </p>
                    {!locked && (
                      <button type="button" onClick={() => retry(m)} className="text-xs font-semibold text-gold-ink underline">
                        Try again
                      </button>
                    )}
                  </div>
                ) : m.kind === "video" ? (
                  <div className="flex size-full flex-col items-center justify-center gap-3 p-3 text-center">
                    <TapeSpinner label="Preparing your video" />
                    <p className="text-xs text-ink-2">This takes a few minutes. You can leave this page; it carries on.</p>
                  </div>
                ) : (
                  <div className="grid size-full place-items-center">
                    <TapeSpinner label="Preparing photo" />
                  </div>
                )}
                {i === firstPhoto && <span className="absolute top-2 left-2 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-on-primary">Cover</span>}
                {!locked && (
                  <button
                    type="button"
                    aria-label={m.kind === "video" ? "Remove the video" : `Remove photo ${i + 1}`}
                    onClick={() => remove(m)}
                    className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-surface/85 text-ink hover:bg-coral-deep hover:text-white"
                  >
                    <CloseIcon size={16} />
                  </button>
                )}
              </div>
              {!locked && (
                <div className="space-y-2 p-2">
                  {m.kind === "video" ? (
                    <p className="flex h-9 items-center px-1 text-sm text-ink-2">Video</p>
                  ) : (
                  <input
                    aria-label={`Describe photo ${i + 1}`}
                    placeholder="Describe the photo"
                    defaultValue={m.altText ?? ""}
                    maxLength={200}
                    onBlur={(e) => saveAlt(m, e.target.value.trim())}
                    className="h-9 w-full rounded-lg bg-surface px-2 text-sm text-ink ring-1 ring-line outline-none placeholder:text-muted focus:ring-2 focus:ring-focus"
                  />
                  )}
                  <div className="flex gap-1">
                    <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${m.kind === "video" ? "the video" : `photo ${i + 1}`} earlier`} className="h-8 flex-1 rounded-lg text-sm font-semibold text-ink-2 ring-1 ring-line hover:text-ink disabled:opacity-30">
                      ←
                    </button>
                    <button type="button" disabled={i === media.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${m.kind === "video" ? "the video" : `photo ${i + 1}`} later`} className="h-8 flex-1 rounded-lg text-sm font-semibold text-ink-2 ring-1 ring-line hover:text-ink disabled:opacity-30">
                      →
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
          {queue.map((u) => (
            <li key={u.key} className="flex aspect-[4/5] flex-col justify-center gap-2 rounded-xl bg-canvas p-3 ring-1 ring-line">
              {u.error ? (
                <>
                  <p className="text-xs break-all text-ink-2">{u.name}</p>
                  <p className="text-xs text-coral-ink">{u.error}</p>
                  <button type="button" onClick={() => setQueue((q) => q.filter((x) => x.key !== u.key))} className="text-left text-xs font-semibold text-ink-2 underline">
                    Dismiss
                  </button>
                </>
              ) : (
                <>
                  <ScissorsProgress progress={u.progress} label={u.kind === "video" ? "Uploading video" : u.phase === "upload" ? "Uploading" : "Preparing"} />
                  {u.kind === "video" && <p className="text-center text-xs text-muted">Keep this page open until the upload finishes.</p>}
                </>
              )}
            </li>
          ))}
          {!locked && room > 0 && (
            <li>
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line text-ink-2 hover:border-primary hover:text-ink"
              >
                <CameraIcon size={24} />
                <span className="text-sm font-semibold">Add photos</span>
              </button>
            </li>
          )}
          {canAddVideo && (
            <li>
              <button
                type="button"
                onClick={() => videoInput.current?.click()}
                className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line px-2 text-center text-ink-2 hover:border-primary hover:text-ink"
              >
                <VideoIcon size={24} />
                <span className="text-sm font-semibold">Add a video</span>
                <span className="text-xs text-muted">Up to 1 minute</span>
              </button>
            </li>
          )}
        </ol>
      )}
      {media.length === 0 && queue.length === 0 && canAddVideo && (
        <button
          type="button"
          onClick={() => videoInput.current?.click()}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-ink-2 ring-1 ring-line hover:text-ink"
        >
          <VideoIcon size={18} />
          Add a video too (up to 1 minute)
        </button>
      )}
      <input ref={input} type="file" accept={ACCEPT} multiple className="sr-only" tabIndex={-1} onChange={(e) => add(e.target.files)} />
      <input ref={videoInput} type="file" accept={VIDEO_ACCEPT} className="sr-only" tabIndex={-1} onChange={(e) => addVideo(e.target.files)} />
      {note && <p className="text-sm text-gold-ink">{note}</p>}
      {error && <p className="text-sm font-medium text-coral-ink">{error}</p>}
    </div>
  );
}

/** The editor's video tile: the poster until tapped, then the video with controls. */
function VideoPreview({ src, poster, seconds }: { src: string; poster: string; seconds: number | null }) {
  const [playing, setPlaying] = useState(false);
  const length = seconds ? clock(seconds) : null;
  if (playing) {
    return <video src={src} poster={poster} autoPlay muted playsInline controls className="size-full bg-black object-contain" aria-label="Your video" />;
  }
  return (
    <button type="button" onClick={() => setPlaying(true)} aria-label={`Play your video${length ? `, ${length}` : ""}`} className="group relative size-full bg-black">
      {/* eslint-disable-next-line @next/next/no-img-element -- compressor-made poster on R2 */}
      <img src={poster} alt="" className="size-full object-cover" />
      <span className="absolute inset-0 grid place-items-center">
        <span className="grid size-12 place-items-center rounded-full bg-black/55 text-white ring-1 ring-white/30 group-hover:bg-black/70">
          <PlayIcon size={22} />
        </span>
      </span>
      {length && (
        <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold tabular-nums text-white">{length}</span>
      )}
    </button>
  );
}
