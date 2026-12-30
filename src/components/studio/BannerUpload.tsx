"use client";

import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { ACCEPT, checkFile, firstError, uploadImage, waitForAsset, type Me } from "@/lib/studio";
import type { PublicImage } from "@/lib/types";
import { ScissorsProgress } from "@/components/brand/ScissorsProgress";
import { Cover } from "@/components/maker/Cover";
import { Avatar } from "@/components/ui/Avatar";
import { QuietButton } from "./fields";

/** Same limit as the server: narrower banners look blurry across a phone screen. */
const MIN_WIDTH = 600;

const image = (id: string, src: Record<string, string> | null): PublicImage | null =>
  src ? { id, alt: null, width: null, height: null, src } : null;

/** Reads the picture's size in the browser, so a too-small banner is caught before uploading. */
async function widthOf(file: File): Promise<number | null> {
  try {
    const bmp = await createImageBitmap(file);
    const w = bmp.width;
    bmp.close();
    return w;
  } catch {
    return null; // the server checks it too
  }
}

/** The wide photo across the top of the maker's page. Without one, the page uses the logo. */
export function BannerUpload({ me, onDone }: { me: Me; onDone: () => void | Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [phase, setPhase] = useState<"upload" | "process">("upload");
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const profile = me.profile;
  if (!profile) return null;
  // Ids change with the picture, so the preview swaps cleanly to a new upload.
  const banner = image(profile.bannerAssetId ?? "banner", profile.bannerSrc);
  const logo = image(profile.logoAssetId ?? "logo", profile.logoSrc);

  async function pick(file: File | undefined) {
    if (!file) return;
    const bad = checkFile(file);
    if (bad) return setError(bad);
    const w = await widthOf(file);
    if (w != null && w < MIN_WIDTH) return setError(`This picture is ${w}px wide. Use one at least ${MIN_WIDTH}px wide, ideally 1500px or more.`);
    setError(null);
    setPhase("upload");
    setProgress(0);
    try {
      const id = await uploadImage(file, { purpose: "banner" }, setProgress);
      setPhase("process");
      const done = await waitForAsset(id);
      if (done.state === "failed") setError(done.failureReason ?? "We couldn't use that picture. Try another.");
      await onDone();
    } catch (e) {
      setError(firstError(e));
    } finally {
      setProgress(null);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    if (!profile?.bannerAssetId) return;
    setRemoving(true);
    setError(null);
    try {
      await api(`/media/${profile.bannerAssetId}`, { method: "DELETE" });
      await onDone();
    } catch (e) {
      setError(firstError(e));
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Preview: the top of the maker page as shoppers will see it. */}
      <div className="overflow-hidden rounded-xl ring-1 ring-line">
        <Cover banner={banner} logo={logo} />
        <div className="relative -mt-7 px-3 pb-3">
          <span className="inline-block rounded-full bg-raised p-0.5">
            <Avatar name={profile.displayName} logo={logo} size={52} ring />
          </span>
        </div>
      </div>
      <p className="text-sm text-ink-2">
        {banner
          ? "Your banner runs across the top of your page."
          : logo
            ? "No banner yet, so your page uses a soft version of your logo. Add a banner to show your work instead."
            : "No banner yet, so your page shows a woven strip. Add a banner, or a logo, to make it yours."}
      </p>

      {progress != null ? (
        <ScissorsProgress progress={progress} label={phase === "upload" ? "Uploading your banner" : "Preparing your banner"} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-label="Banner picture"
            onChange={(e) => pick(e.target.files?.[0])}
          />
          <QuietButton type="button" onClick={() => input.current?.click()} disabled={removing}>
            {banner ? "Change banner" : "Upload banner"}
          </QuietButton>
          {banner && (
            <QuietButton type="button" onClick={remove} disabled={removing}>
              {removing ? "Removing…" : "Remove banner"}
            </QuietButton>
          )}
        </div>
      )}
      <p className="text-xs text-muted">A wide photo works best, about 1500 × 500. The middle of it always shows. JPEG, PNG or WebP, up to 10 MB.</p>
      {error && <p className="text-sm font-medium text-coral-ink">{error}</p>}
    </div>
  );
}
