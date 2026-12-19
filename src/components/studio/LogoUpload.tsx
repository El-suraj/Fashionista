"use client";

import { useRef, useState } from "react";
import { ACCEPT, checkFile, firstError, uploadImage, waitForAsset, type Me } from "@/lib/studio";
import { ScissorsProgress } from "@/components/brand/ScissorsProgress";
import { Avatar } from "@/components/ui/Avatar";
import { QuietButton } from "./fields";

/** Profile picture or logo. Uploaded straight to storage, then resized by the image worker. */
export function LogoUpload({ me, onDone }: { me: Me; onDone: () => void | Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [phase, setPhase] = useState<"upload" | "process">("upload");
  const [error, setError] = useState<string | null>(null);
  const name = me.profile?.displayName ?? "You";
  const logo = me.profile?.logoSrc ? { id: "logo", alt: null, width: null, height: null, src: me.profile.logoSrc } : null;

  async function pick(file: File | undefined) {
    if (!file) return;
    const bad = checkFile(file);
    if (bad) return setError(bad);
    setError(null);
    setPhase("upload");
    setProgress(0);
    try {
      const id = await uploadImage(file, { purpose: "logo" }, setProgress);
      setPhase("process");
      const done = await waitForAsset(id);
      if (done.state === "failed") setError(done.failureReason ?? "We couldn't use that image. Try another.");
      await onDone();
    } catch (e) {
      setError(firstError(e));
    } finally {
      setProgress(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-5">
      <Avatar name={name} logo={logo} size={88} ring />
      <div className="min-w-0 flex-1 space-y-2">
        {progress != null ? (
          <ScissorsProgress progress={progress} label={phase === "upload" ? "Uploading your logo" : "Preparing your logo"} />
        ) : (
          <>
            <input ref={input} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} onChange={(e) => pick(e.target.files?.[0])} />
            <QuietButton type="button" onClick={() => input.current?.click()}>
              {logo ? "Change logo" : "Upload logo"}
            </QuietButton>
            <p className="text-xs text-muted">Square works best. JPEG, PNG or WebP, up to 10 MB.</p>
          </>
        )}
        {error && <p className="text-sm font-medium text-coral-ink">{error}</p>}
      </div>
    </div>
  );
}
