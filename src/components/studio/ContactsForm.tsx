"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { contactValues, type Me } from "@/lib/studio";
import { TapeSpinner } from "@/components/brand/TapeLoader";
import { CloseIcon } from "@/components/ui/icons";
import { FormError, PrimaryButton, TextField } from "./fields";

/** The ways shoppers reach a maker. Shown publicly, separate from the private verified phone. */
export function ContactsForm({ me, onSaved }: { me: Me; onSaved: () => void | Promise<void> }) {
  const start = contactValues(me);
  const [whatsapp, setWhatsapp] = useState(start.whatsapp);
  const [phone, setPhone] = useState(start.phone);
  const [instagram, setInstagram] = useState(start.instagram);
  const [links, setLinks] = useState<string[]>(start.otherLinks);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const linkError = Object.entries(fields).find(([k]) => k.startsWith("otherLinks"))?.[1];

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setFields({});
        try {
          await api("/me/contacts", {
            method: "PUT",
            json: { whatsapp: whatsapp || null, phone: phone || null, instagram: instagram || null, otherLinks: links.filter(Boolean) },
          });
          await onSaved();
        } catch (err) {
          if (err instanceof ApiError && err.fields) setFields(err.fields);
          else setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="rounded-xl bg-emerald-soft px-3 py-2.5 text-sm text-emerald-ink">
        Add at least one of WhatsApp, phone or Instagram. Shoppers tap these to reach you.
      </p>
      <TextField label="WhatsApp number" type="tel" inputMode="tel" placeholder="0803 000 0000" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} error={fields.whatsapp} optional />
      <TextField label="Phone for calls" type="tel" inputMode="tel" placeholder="0803 000 0000" value={phone} onChange={(e) => setPhone(e.target.value)} error={fields.phone} optional />
      <TextField label="Instagram" autoCapitalize="none" spellCheck={false} placeholder="@yourbrand" value={instagram} onChange={(e) => setInstagram(e.target.value)} error={fields.instagram} optional />

      <fieldset className="space-y-2">
        <legend className="flex w-full items-baseline justify-between text-sm font-semibold text-ink">
          Other links <span className="text-xs font-normal text-muted">Optional, up to 5</span>
        </legend>
        {links.map((l, i) => (
          <div key={i} className="flex gap-2">
            <input
              aria-label={`Link ${i + 1}`}
              type="url"
              inputMode="url"
              placeholder="https://"
              value={l}
              onChange={(e) => setLinks(links.map((x, j) => (j === i ? e.target.value : x)))}
              className="h-12 w-full rounded-xl bg-canvas px-3 text-[16px] text-ink ring-1 ring-line outline-none placeholder:text-muted focus:ring-2 focus:ring-focus"
            />
            <button
              type="button"
              aria-label={`Remove link ${i + 1}`}
              onClick={() => setLinks(links.filter((_, j) => j !== i))}
              className="grid size-12 shrink-0 place-items-center rounded-xl text-ink-2 ring-1 ring-line hover:bg-canvas"
            >
              <CloseIcon size={18} />
            </button>
          </div>
        ))}
        {links.length < 5 && (
          <button type="button" onClick={() => setLinks([...links, ""])} className="-my-2 self-start py-2 text-sm font-semibold text-gold-ink hover:underline">
            Add a link
          </button>
        )}
        {linkError && <p className="text-sm font-medium text-coral-ink">Links must start with https:// or http://</p>}
      </fieldset>

      <FormError error={error} />
      <PrimaryButton type="submit" busy={busy} className="w-full sm:w-auto">
        {busy ? <TapeSpinner label="Saving" /> : "Save contacts"}
      </PrimaryButton>
    </form>
  );
}
