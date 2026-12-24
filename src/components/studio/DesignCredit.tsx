"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { firstError, type MyDesign } from "@/lib/studio";
import type { PublicMakerProfile } from "@/lib/types";
import { TapeSpinner } from "@/components/brand/TapeLoader";
import { CheckIcon } from "@/components/ui/icons";
import { toast } from "@/components/ui/toast";
import { ChoiceCards, PrimaryButton, QuietButton, TextField } from "./fields";

type Who = "maker" | "other";
type Lookup = { state: "idle" | "checking" | "found" | "missing" | "self"; name?: string };
/** What the server said about one handle. */
type Checked = { handle: string; state: "found" | "missing" | "idle"; name?: string };

/**
 * Optional "Original design by …" credit for a post. Crediting a designer never changes
 * who owns the post. A Fashionista maker is linked to their page; nobody's contact details
 * are shown.
 */
export function DesignCredit({
  value,
  onChange,
  ownHandle,
  disabled,
  error,
}: {
  value: string | null;
  onChange: (designId: string | null) => void;
  ownHandle: string | null;
  disabled?: boolean;
  error?: string;
}) {
  const [designs, setDesigns] = useState<MyDesign[] | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let alive = true;
    api<{ items: MyDesign[] }>("/designs")
      .then((r) => alive && setDesigns(r.items))
      .catch(() => alive && setDesigns([]));
    return () => {
      alive = false;
    };
  }, []);

  const current = designs?.find((d) => d.id === value) ?? null;
  const reusable = (designs ?? []).filter((d) => d.id !== value);

  return (
    <fieldset className="space-y-3" aria-describedby="design-credit-hint">
      <legend className="flex w-full items-baseline justify-between text-sm font-semibold text-ink">
        Design credit
        <span className="text-xs font-normal text-muted">Optional</span>
      </legend>
      <p id="design-credit-hint" className="-mt-1 text-xs text-muted">
        Made this from someone else&rsquo;s design? Credit them here. The post stays yours.
      </p>

      {designs === null ? (
        <TapeSpinner label="Loading your credits" />
      ) : current ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas p-3 ring-1 ring-line">
          <div className="min-w-0 text-sm">
            <p className="text-ink">
              Original design by <span className="font-semibold text-gold-ink">{current.creditName}</span>
            </p>
            <p className="truncate text-xs text-muted">
              {current.title}
              {current.creditHandle && ` · links to @${current.creditHandle}`}
            </p>
          </div>
          {!disabled && (
            <button type="button" onClick={() => onChange(null)} className="-my-2 py-2 text-sm font-semibold text-coral-ink hover:underline">
              Remove credit
            </button>
          )}
        </div>
      ) : value ? (
        // A credit we couldn't load (e.g. made on another device just now): still removable.
        !disabled && (
          <QuietButton type="button" onClick={() => onChange(null)}>
            Remove credit
          </QuietButton>
        )
      ) : adding ? (
        <AddCredit
          ownHandle={ownHandle}
          onCancel={() => setAdding(false)}
          onAdded={(d) => {
            setDesigns((list) => [d, ...(list ?? [])]);
            onChange(d.id);
            setAdding(false);
            toast("Credit added. Save the post to show it.");
          }}
        />
      ) : (
        !disabled && (
          <div className="space-y-3">
            <QuietButton type="button" onClick={() => setAdding(true)}>
              Credit a designer
            </QuietButton>
            {reusable.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs text-muted">Or use a credit you&rsquo;ve added before</p>
                <ul className="flex flex-wrap gap-2">
                  {reusable.slice(0, 8).map((d) => (
                    <li key={d.id}>
                      <button
                        type="button"
                        onClick={() => onChange(d.id)}
                        className="rounded-full bg-canvas px-3 py-1.5 text-left text-xs font-semibold text-ink-2 ring-1 ring-line hover:text-ink hover:ring-muted"
                      >
                        {d.title} · {d.creditName}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )
      )}
      {error && <p className="text-sm font-medium text-coral-ink">{error}</p>}
    </fieldset>
  );
}

function AddCredit({ ownHandle, onCancel, onAdded }: { ownHandle: string | null; onCancel: () => void; onAdded: (d: MyDesign) => void }) {
  const [title, setTitle] = useState("");
  const [who, setWho] = useState<Who>("maker");
  const [handle, setHandle] = useState("");
  const [name, setName] = useState("");
  const [checked, setChecked] = useState<Checked | null>(null);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const cleanHandle = handle.trim().replace(/^@/, "").toLowerCase();
  const isSelf = cleanHandle === ownHandle;
  const lookup: Lookup =
    cleanHandle.length < 2
      ? { state: "idle" }
      : isSelf
        ? { state: "self" }
        : checked?.handle === cleanHandle
          ? { state: checked.state, name: checked.name }
          : { state: "checking" };

  // Check the handle as they type, so they see whose page the credit will link to.
  useEffect(() => {
    if (who !== "maker" || cleanHandle.length < 2 || isSelf) return;
    let alive = true;
    const t = setTimeout(() => {
      api<PublicMakerProfile>(`/makers/${encodeURIComponent(cleanHandle)}`)
        .then((p) => alive && setChecked({ handle: cleanHandle, state: "found", name: p.displayName }))
        .catch((e) => alive && setChecked({ handle: cleanHandle, state: e instanceof ApiError && e.status === 404 ? "missing" : "idle" }));
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [cleanHandle, who, isSelf]);

  const lookupNote =
    cleanHandle.length < 2
      ? "The credit links to their Fashionista page."
      : lookup.state === "checking"
        ? "Checking…"
        : lookup.state === "found"
          ? `Credits ${lookup.name}`
          : lookup.state === "missing"
            ? "No maker with that handle."
            : lookup.state === "self"
              ? "That's you. Your own designs don't need a credit."
              : undefined;

  const ready =
    title.trim().length >= 2 && !busy && (who === "maker" ? lookup.state === "found" && cleanHandle.length >= 2 : name.trim().length >= 2);

  async function add() {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const d = await api<MyDesign>("/designs", {
        method: "POST",
        json: who === "maker" ? { title, creditedMakerHandle: cleanHandle } : { title, creditedName: name },
      });
      onAdded(d);
    } catch (e) {
      if (e instanceof ApiError && e.fields) setFields(e.fields);
      else setError(firstError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="group" aria-label="New design credit" className="space-y-4 rounded-xl bg-canvas p-4 ring-1 ring-line">
      <TextField label="Design name" placeholder="e.g. Royal kaftan" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} error={fields.title} />
      <ChoiceCards<Who>
        label="Who designed it?"
        value={who}
        onChange={setWho}
        options={[
          { value: "maker", label: "A maker on Fashionista", note: "Links to their page" },
          { value: "other", label: "Someone else", note: "Type their name" },
        ]}
      />
      {who === "maker" ? (
        <TextField
          label="Their Fashionista handle"
          placeholder="kemi.embroidery"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={40}
          value={handle}
          onChange={(e) => setHandle(e.target.value)}
          hint={
            lookup.state === "found" && cleanHandle.length >= 2 ? (
              <span className="inline-flex items-center gap-1 text-emerald-ink">
                <CheckIcon size={14} /> {lookupNote}
              </span>
            ) : (
              lookupNote
            )
          }
          error={fields.creditedMakerHandle}
        />
      ) : (
        <TextField
          label="Designer's name"
          placeholder="Their full name"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          hint="Shown as written. Only credit people whose design this really is."
          error={fields.creditedName}
        />
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-coral-ink">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <PrimaryButton type="button" disabled={!ready} busy={busy} onClick={add} className="h-11">
          {busy ? <TapeSpinner label="Adding credit" /> : "Add credit"}
        </PrimaryButton>
        <QuietButton type="button" onClick={onCancel}>
          Cancel
        </QuietButton>
      </div>
    </div>
  );
}
