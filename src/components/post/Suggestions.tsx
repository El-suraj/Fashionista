"use client";

import { useId, useState } from "react";
import type { PublicSuggestion } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { TapeSpinner } from "@/components/brand/TapeLoader";

const MAX = 500;

/** Comment-style list. Every suggestion is shown as "Guest"; nothing identifies the writer. */
export function SuggestionList({ items }: { items: PublicSuggestion[] }) {
  if (!items.length) {
    return <p className="py-2 text-sm text-muted">No suggestions yet. Tell the maker what you&rsquo;d change.</p>;
  }
  return (
    <ul className="space-y-3.5">
      {items.map((s) => (
        <SuggestionItem key={s.id} s={s} />
      ))}
    </ul>
  );
}

function SuggestionItem({ s }: { s: PublicSuggestion }) {
  const [step, setStep] = useState<"idle" | "confirm" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const report = async () => {
    setStep("sending");
    setError(null);
    try {
      await api(`/suggestions/${s.id}/reports`, { method: "POST", json: {} });
      setStep("done");
    } catch (e) {
      setError((e as ApiError).message);
      setStep("confirm");
    }
  };

  return (
    <li className="flex gap-2.5">
      <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-canvas font-display text-xs text-ink-2 ring-1 ring-line">
        G
      </span>
      <div className="min-w-0 flex-1 text-sm leading-snug">
        <p>
          <span className="font-semibold">Guest</span> <span className="break-words text-ink-2">{s.body}</span>
        </p>
        <div className="mt-0.5 flex items-center gap-3 text-xs text-muted">
          <time dateTime={s.createdAt}>{timeAgo(s.createdAt)}</time>
          {step === "idle" && (
            <button type="button" onClick={() => setStep("confirm")} className="-my-2 py-2 font-medium hover:text-coral-ink">
              Report
            </button>
          )}
          {(step === "confirm" || step === "sending") && (
            <span className="flex items-center gap-3" role="group" aria-label="Report this suggestion?">
              <span className="text-ink-2">Report this suggestion?</span>
              <button type="button" onClick={report} disabled={step === "sending"} className="-my-2 py-2 font-semibold text-coral-ink disabled:opacity-50">
                {step === "sending" ? "Reporting…" : "Report"}
              </button>
              <button type="button" onClick={() => setStep("idle")} className="-my-2 py-2 font-medium">
                Cancel
              </button>
            </span>
          )}
          {step === "done" && (
            <span role="status" className="text-emerald-ink">
              Reported. Thanks.
            </span>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-1 text-xs text-coral-ink">
            {error}
          </p>
        )}
      </div>
    </li>
  );
}

/** Posts straight away. `compact` = one-line composer under a post (Instagram's comment box). */
export function SuggestionComposer({
  listingId,
  onPosted,
  compact = false,
  autoFocus = false,
}: {
  listingId: string;
  onPosted: (s: PublicSuggestion) => void;
  compact?: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = body.trim().length >= 2 && !busy;

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ suggestion: PublicSuggestion }>(`/listings/${listingId}/suggestions`, { method: "POST", json: { body } });
      setBody("");
      onPosted(r.suggestion);
    } catch (e) {
      const ae = e as ApiError;
      setError(ae.fields?.body ?? ae.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className={compact ? "" : "space-y-3"}
    >
      <label htmlFor={`${id}-body`} className={compact ? "sr-only" : "block text-sm text-ink-2"}>
        Suggest a change to this look
      </label>
      {compact ? (
        <div className="flex items-center gap-2">
          <input
            id={`${id}-body`}
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, MAX))}
            placeholder="Add a suggestion…"
            maxLength={MAX}
            autoComplete="off"
            aria-invalid={!!error}
            aria-describedby={`${id}-note`}
            className="h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
          />
          <button type="submit" disabled={!ready} className="h-11 px-1 text-sm font-bold text-primary disabled:opacity-40">
            {busy ? <TapeSpinner label="Posting" /> : "Post"}
          </button>
        </div>
      ) : (
        <textarea
          id={`${id}-body`}
          value={body}
          onChange={(e) => setBody(e.target.value.slice(0, MAX))}
          rows={4}
          autoFocus={autoFocus}
          maxLength={MAX}
          placeholder="e.g. Try gold embroidery on the cuffs."
          aria-invalid={!!error}
          aria-describedby={`${id}-note`}
          className="w-full resize-none rounded-xl bg-canvas p-3 text-base ring-1 ring-line outline-none focus:ring-2 focus:ring-focus"
        />
      )}
      <p id={`${id}-note`} className={`flex justify-between text-xs text-muted ${compact ? "sr-only" : ""}`}>
        <span>Shown to everyone as &ldquo;Guest&rdquo;. No links. The maker can hide it.</span>
        {!compact && <span>{body.length}/{MAX}</span>}
      </p>
      {error && (
        <p role="alert" className="text-sm font-medium text-coral-ink">
          {error}
        </p>
      )}
      {!compact && (
        <button type="submit" disabled={!ready} className="h-12 w-full rounded-full bg-primary font-semibold text-on-primary hover:bg-primary-2 disabled:opacity-40">
          {busy ? <TapeSpinner label="Posting" /> : "Post suggestion"}
        </button>
      )}
    </form>
  );
}
