"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { InquiryOptions, PublicSuggestion } from "@/lib/types";
import { SuggestionComposer } from "./Suggestions";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { TapeLoader } from "@/components/brand/TapeLoader";
import { CameraIcon, CheckIcon, CopyIcon, PhoneIcon, WhatsAppIcon } from "@/components/ui/icons";
import { toast } from "@/components/ui/toast";

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Contact — built from CURRENT data each time it opens. Never pretends to send.
// ---------------------------------------------------------------------------
export function ContactSheet({
  listingId,
  open,
  onClose,
  title,
  heading,
}: {
  listingId: string;
  open: boolean;
  onClose: () => void;
  title: string;
  heading: string;
}) {
  return (
    <BottomSheet open={open} onClose={onClose} title={heading}>
      <ContactOptions listingId={listingId} title={title} />
    </BottomSheet>
  );
}

/** Mounted only while the sheet is open, so every opening fetches fresh options. */
function ContactOptions({ listingId, title }: { listingId: string; title: string }) {
  const [state, setState] = useState<{ status: "loading" | "ready" | "gone" | "error"; data?: InquiryOptions; error?: string }>({
    status: "loading",
  });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    api<InquiryOptions>(`/listings/${listingId}/inquiry`)
      .then((data) => alive && setState({ status: "ready", data }))
      .catch((e: ApiError) => alive && setState({ status: e.status === 404 ? "gone" : "error", error: e.message }));
    return () => {
      alive = false;
    };
  }, [listingId]);

  const icon = { whatsapp: <WhatsAppIcon />, phone: <PhoneIcon />, instagram: <CameraIcon /> };
  const CHANNEL_STYLE = {
    whatsapp: "bg-emerald text-white",
    phone: "bg-indigo text-white",
    instagram: "bg-magenta-soft text-magenta-ink",
  } as const;

  return (
    <>
      {state.status === "loading" && <TapeLoader className="py-8" label="Getting contact options…" />}
      {state.status === "gone" && <p className="pb-6 text-sm text-ink-2">This post isn&apos;t available anymore.</p>}
      {state.status === "error" && <p className="pb-6 text-sm text-ink-2">{state.error}</p>}
      {state.status === "ready" && state.data && (
        <div className="space-y-3 pb-4">
          <p className="text-sm text-ink-2">
            About <span className="font-medium text-ink">{title}</span>. Your message opens with the post link filled in. Add fabric, colour, size
            or deadline before you send it.
          </p>
          <ul className="space-y-2">
            {state.data.options.map((o) => (
              <li key={o.kind}>
                <a
                  href={o.href}
                  target={o.kind === "phone" ? undefined : "_blank"}
                  rel="noopener noreferrer"
                  className={`flex min-h-13 items-center gap-3 rounded-2xl px-4 py-3 font-semibold transition-opacity hover:opacity-90 ${CHANNEL_STYLE[o.kind]}`}
                >
                  {icon[o.kind]}
                  <span>
                    {o.kind === "whatsapp" ? "Open WhatsApp" : o.kind === "phone" ? "Call the maker" : "Open Instagram"}
                  </span>
                </a>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copy(state.data!.copyText);
                  setCopied(ok);
                  if (!ok) toast("Couldn't copy — select the text below instead.");
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-dashed border-line px-4 py-3 text-left font-medium hover:bg-canvas"
              >
                {copied ? <CheckIcon className="text-emerald-ink" /> : <CopyIcon />}
                <span>{copied ? "Message and link copied" : "Copy message and link"}</span>
              </button>
            </li>
          </ul>
          <details className="text-sm">
            <summary className="cursor-pointer text-muted">Show the message</summary>
            <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-canvas p-3 font-sans text-ink-2 select-all">{state.data.copyText}</pre>
          </details>
          <p className="rounded-lg bg-canvas p-3 text-xs leading-relaxed text-muted">
            Opening WhatsApp, a call or Instagram doesn&apos;t send anything, place an order or hold an item. The maker confirms price, timing
            and availability with you directly.
          </p>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Suggest a change — posts straight away as "Guest".
// ---------------------------------------------------------------------------
export function SuggestSheet({
  listingId,
  open,
  onClose,
  onPosted,
}: {
  listingId: string;
  open: boolean;
  onClose: () => void;
  onPosted?: (s: PublicSuggestion) => void;
}) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Suggest a change">
      <div className="pb-4">
        <SuggestionComposer
          listingId={listingId}
          autoFocus
          onPosted={(s) => {
            onPosted?.(s);
            onClose();
            toast("Suggestion posted");
          }}
        />
      </div>
    </BottomSheet>
  );
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------
const REASONS = [
  { id: "spam", label: "Spam or scam" },
  { id: "offensive", label: "Offensive or abusive" },
  { id: "not_original", label: "Not their work / missing credit" },
  { id: "misleading", label: "Misleading price or description" },
  { id: "other", label: "Something else" },
] as const;

export function ReportSheet({ listingId, open, onClose }: { listingId: string; open: boolean; onClose: () => void }) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Report this post">
      <ReportForm listingId={listingId} onClose={onClose} />
    </BottomSheet>
  );
}

function ReportForm({ listingId, onClose }: { listingId: string; onClose: () => void }) {
  const [reason, setReason] = useState<(typeof REASONS)[number]["id"] | null>(null);
  const [details, setDetails] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  return status === "sent" ? (
        <div className="space-y-3 pb-6 text-center">
          <CheckIcon size={36} className="mx-auto text-emerald-ink" />
          <p className="font-medium">Thanks, the Fashionista team will take a look.</p>
          <button type="button" onClick={onClose} className="mt-2 h-11 rounded-full bg-primary px-6 font-semibold text-on-primary">
            Done
          </button>
        </div>
      ) : (
        <form
          className="space-y-3 pb-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!reason) return;
            setStatus("sending");
            setError(null);
            try {
              await api(`/listings/${listingId}/reports`, { method: "POST", json: { reason, details: details.trim() || undefined } });
              setStatus("sent");
            } catch (err) {
              setError((err as ApiError).message);
              setStatus("idle");
            }
          }}
        >
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm text-ink-2">Why are you reporting it?</legend>
            {REASONS.map((r) => (
              <label key={r.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line px-3 has-[:checked]:border-primary">
                <input type="radio" name="reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} className="size-4 accent-primary" />
                <span className="text-sm">{r.label}</span>
              </label>
            ))}
          </fieldset>
          <label className="block text-sm">
            <span className="text-ink-2">Anything else? (optional)</span>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value.slice(0, 300))}
              rows={2}
              className="mt-1 w-full resize-none rounded-xl border border-line p-3 text-base outline-none focus:border-primary"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm font-medium text-coral-ink">
              {error}
            </p>
          )}
          <button type="submit" disabled={!reason || status === "sending"} className="h-12 w-full rounded-full bg-primary font-semibold text-on-primary disabled:opacity-40">
            {status === "sending" ? "Sending…" : "Send report"}
          </button>
        </form>
      );
}

export async function shareListing(url: string, title: string) {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ url, title: `${title} on Fashionista` });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // user closed the share sheet
    }
  }
  if (await copy(url)) toast("Link copied");
  else toast("Couldn't copy the link");
}
