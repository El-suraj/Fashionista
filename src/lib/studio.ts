"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "./api";
import type { Specialty } from "./types";

// ---------------------------------------------------------------------------
// The signed-in maker (GET /api/v1/me). Only ever their own private fields.
// ---------------------------------------------------------------------------

export interface Me {
  role: "maker" | "moderator";
  email: string | null;
  verifiedPhone: string | null;
  phoneVerified: boolean;
  /** 0 = email only; 1 = phone verified (Tier 1, needed to go live). */
  tier: 0 | 1;
  profile: {
    handle: string;
    displayName: string;
    city: string;
    specialties: Specialty[];
    logoAssetId: string | null;
    logoSrc: Record<string, string> | null;
    bannerAssetId: string | null;
    bannerSrc: Record<string, string> | null;
  } | null;
  contacts: { kind: "whatsapp" | "phone" | "instagram" | "other_link"; value: string }[];
  canPublish: boolean;
}

/** undefined = loading, null = signed out. */
export function useMe() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const refresh = useCallback(async () => {
    try {
      setMe((await api<{ me: Me | null }>("/me")).me);
    } catch {
      setMe(null);
    }
  }, []);
  useEffect(() => {
    let alive = true;
    api<{ me: Me | null }>("/me")
      .then((r) => alive && setMe(r.me))
      .catch(() => alive && setMe(null));
    return () => {
      alive = false;
      // Next keeps visited pages mounted but hidden (<Activity>). Forget the
      // answer when hidden so a page shown again re-checks the session instead
      // of acting on a stale "signed out" (or "signed in") answer.
      setMe(undefined);
    };
  }, []);
  return { me, refresh, setMe };
}

/** Public contact values from GET /me, keyed for the contacts form. */
export function contactValues(me: Me) {
  const get = (k: Me["contacts"][number]["kind"]) => me.contacts.find((c) => c.kind === k)?.value ?? "";
  return {
    whatsapp: get("whatsapp"),
    phone: get("phone"),
    instagram: get("instagram"),
    otherLinks: me.contacts.filter((c) => c.kind === "other_link").map((c) => c.value),
  };
}

export const hasPublicContact = (me: Me) => me.contacts.some((c) => c.kind !== "other_link");

// ---------------------------------------------------------------------------
// Owner's view of a post (GET /api/v1/me/listings/:id)
// ---------------------------------------------------------------------------

export type ListingStatus = "draft" | "published" | "hidden_for_review" | "removed";

export interface OwnerMedia {
  id: string;
  kind: "image" | "video";
  state: "pending" | "processing" | "ready" | "failed";
  altText: string | null;
  sortOrder: number;
  failureReason: string | null;
  /** Photos: width → URL. */
  src: Record<string, string> | null;
  /** Videos, once ready. */
  video: { src: string; poster: string } | null;
  durationSeconds: number | null;
}

export interface OwnerListing {
  id: string;
  slug: string;
  status: ListingStatus;
  version: number;
  heading: string | null;
  description: string | null;
  sellingType: "ready_made" | "made_to_order" | null;
  priceKind: "fixed" | "starting" | "quote" | null;
  amountMinor: number | null;
  currency: string;
  priceCovers: "complete_garment" | "sewing_labour" | "design_embroidery" | "pattern" | null;
  city: string | null;
  tags: ("embroidery" | "sewing_patterns")[];
  designId: string | null;
  likeCount: number;
  publishedAt: string | null;
  updatedAt: string;
  media: OwnerMedia[];
}

/** One of the maker's design credits: shown on a post as "Original design by <creditName>". */
export interface MyDesign {
  id: string;
  title: string;
  creditName: string;
  /** Set when the designer is a Fashionista maker: the post links to their page. */
  creditHandle: string | null;
  createdAt: string;
}

/** `tone` sits on the dark page; `solid` sits on top of photos, where tints wash out. */
export const STATUS_LABEL: Record<ListingStatus, { label: string; tone: string; solid: string }> = {
  draft: { label: "Draft", tone: "bg-canvas text-ink-2 ring-1 ring-line", solid: "bg-surface/90 text-ink" },
  published: { label: "Live", tone: "bg-emerald-soft text-emerald-ink", solid: "bg-emerald text-white" },
  hidden_for_review: { label: "Under review", tone: "bg-gold-soft text-gold-ink", solid: "bg-gold text-on-primary" },
  removed: { label: "Removed", tone: "bg-coral-soft text-coral-ink", solid: "bg-coral-deep text-white" },
};

// ---------------------------------------------------------------------------
// Photo upload: reserve → PUT bytes straight to storage (real progress) → confirm → wait.
// ---------------------------------------------------------------------------

export const ACCEPT = "image/jpeg,image/png,image/webp";
export const MAX_BYTES = 10 * 1024 * 1024;

export function checkFile(f: File): string | null {
  if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return `${f.name}: use a JPEG, PNG or WebP photo.`;
  if (f.size > MAX_BYTES) return `${f.name} is larger than 10 MB.`;
  return null;
}

type Reserve = { purpose: "listing"; listingId: string } | { purpose: "logo" } | { purpose: "banner" };

export async function uploadImage(file: File, target: Reserve, onProgress: (fraction: number) => void): Promise<string> {
  const slot = await api<{ assetId: string; uploadUrl: string }>("/media/uploads", {
    method: "POST",
    json: { ...target, contentType: file.type, byteSize: file.size },
  });
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", slot.uploadUrl);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError(xhr.status, "upload_failed", "The upload didn't finish. Try again.")));
    xhr.onerror = () => reject(new ApiError(0, "network", "The upload was interrupted. Check your connection and try again."));
    const body = new FormData(); // same shape as Supabase's own client
    body.append("cacheControl", "3600");
    body.append("", file);
    xhr.send(body);
  });
  onProgress(1);
  await api(`/media/${slot.assetId}/complete`, { method: "POST", json: {} });
  return slot.assetId;
}

/** Polls until the image worker has made the resized copies (or gave up). */
export async function waitForAsset(assetId: string, signal?: AbortSignal) {
  for (let i = 0; i < 90; i++) {
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    const a = await api<{ state: OwnerMedia["state"]; failureReason: string | null; src: Record<string, string> | null }>(`/media/${assetId}`);
    if (a.state === "ready" || a.state === "failed") return a;
    await new Promise((r) => setTimeout(r, i < 10 ? 1200 : 3000));
  }
  return { state: "processing" as const, failureReason: null, src: null };
}

// ---------------------------------------------------------------------------
// Video upload: reserve → PUT the original straight to R2 (real progress) → confirm.
// The compressor on our server then takes a few minutes; the editor polls for it.
// ---------------------------------------------------------------------------

export const VIDEO_ACCEPT = "video/mp4,video/quicktime,video/webm,video/3gpp,.mp4,.mov,.webm,.3gp";
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 60;

/** Some phones leave a video's type blank: go by the file name then. */
export function videoType(f: File): string | null {
  if (["video/mp4", "video/quicktime", "video/webm", "video/3gpp"].includes(f.type)) return f.type;
  const ext = f.name.toLowerCase().split(".").pop();
  return ({ mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", "3gp": "video/3gpp" } as Record<string, string>)[ext ?? ""] ?? null;
}

/** Length in seconds as the browser reads it, or null if it can't (the server checks anyway). */
export function readDuration(f: File): Promise<number | null> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(f);
    const done = (d: number | null) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      v.removeAttribute("src");
      resolve(d);
    };
    const timer = setTimeout(() => done(null), 8000);
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => done(null);
    v.src = url;
  });
}

/** A problem to show before uploading, or null. Returns the length when it could be read. */
export async function checkVideo(f: File): Promise<{ problem: string | null; type: string | null; duration: number | null }> {
  const type = videoType(f);
  if (!type) return { problem: `${f.name}: use an MP4, MOV or WebM video.`, type, duration: null };
  if (f.size > MAX_VIDEO_BYTES) {
    return { problem: `${f.name} is larger than 200 MB. Record at 1080p or trim it, then try again.`, type, duration: null };
  }
  const duration = await readDuration(f);
  if (duration != null && duration > MAX_VIDEO_SECONDS + 0.5) {
    return { problem: `This video is ${Math.round(duration)} seconds. Trim it to ${MAX_VIDEO_SECONDS} seconds or less.`, type, duration };
  }
  return { problem: null, type, duration };
}

export async function uploadVideo(
  file: File,
  listingId: string,
  meta: { type: string; duration: number | null },
  onProgress: (fraction: number) => void,
): Promise<string> {
  const slot = await api<{ assetId: string; uploadUrl: string; contentType: string }>("/media/videos", {
    method: "POST",
    json: {
      listingId,
      contentType: meta.type,
      byteSize: file.size,
      ...(meta.duration != null ? { durationSeconds: Math.round(meta.duration * 10) / 10 } : {}),
    },
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", slot.uploadUrl);
      // Must match what the link was signed for, or storage refuses it.
      xhr.setRequestHeader("Content-Type", slot.contentType);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () =>
        xhr.status >= 200 && xhr.status < 300
          ? resolve()
          : reject(new ApiError(xhr.status, "upload_failed", "The upload didn't finish. Try again."));
      xhr.onerror = () => reject(new ApiError(0, "network", "The upload was interrupted. Check your connection and try again."));
      xhr.send(file);
    });
    onProgress(1);
    await api(`/media/${slot.assetId}/complete`, { method: "POST", json: {} });
  } catch (e) {
    // Free the post's video slot so the maker can simply try again.
    await api(`/media/${slot.assetId}`, { method: "DELETE" }).catch(() => {});
    throw e;
  }
  return slot.assetId;
}

export function firstError(e: unknown): string {
  if (e instanceof ApiError) return e.fields ? Object.values(e.fields)[0] : e.message;
  return "Something went wrong. Try again.";
}
