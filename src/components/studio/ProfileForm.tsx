"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { SPECIALTY_LABEL } from "@/lib/format";
import type { Me } from "@/lib/studio";
import type { Specialty } from "@/lib/types";
import { TapeSpinner } from "@/components/brand/TapeLoader";
import { ChipPicker, FormError, PrimaryButton, TextField } from "./fields";

const SPECIALTIES: Specialty[] = ["tailor", "designer", "embroiderer", "pattern_maker", "other"];
/** Selected state: the solid version of each kind's cloth colour. */
const SPECIALTY_SOLID: Record<Specialty, string> = {
  tailor: "bg-indigo text-white",
  designer: "bg-magenta text-white",
  embroiderer: "bg-emerald text-white",
  pattern_maker: "bg-gold text-on-primary",
  other: "bg-ink-2 text-surface",
};

/** Handle, name, city, kinds of work. Used for first-time setup and later edits. */
export function ProfileForm({ me, submitLabel, onSaved }: { me: Me; submitLabel: string; onSaved: () => void | Promise<void> }) {
  const p = me.profile;
  const [handle, setHandle] = useState(p?.handle ?? "");
  const [displayName, setDisplayName] = useState(p?.displayName ?? "");
  const [city, setCity] = useState(p?.city ?? "");
  const [specialties, setSpecialties] = useState<Specialty[]>(p?.specialties ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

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
          await api("/me/profile", { method: "PUT", json: { handle, displayName, city, specialties } });
          await onSaved();
        } catch (err) {
          if (err instanceof ApiError && err.fields) setFields(err.fields);
          else setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <TextField
        label="Business or maker name"
        autoComplete="organization"
        placeholder="Amaka Stitches"
        value={displayName}
        onChange={(e) => setDisplayName(e.target.value)}
        error={fields.displayName}
      />
      <TextField
        label="Handle"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="amaka.stitches"
        value={handle}
        onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/\s+/g, ""))}
        hint={
          <>
            Your page will be <span className="font-semibold text-ink-2">fashionista/m/{handle || "yourhandle"}</span>. Letters, numbers, dot or
            underscore.
          </>
        }
        error={fields.handle}
      />
      <TextField label="City" autoComplete="address-level2" placeholder="Abuja" value={city} onChange={(e) => setCity(e.target.value)} error={fields.city} />
      <ChipPicker
        label="What kind of work do you do?"
        hint="Choose up to 5."
        options={SPECIALTIES.map((s) => ({ value: s, label: SPECIALTY_LABEL[s], tone: SPECIALTY_SOLID[s] }))}
        value={specialties}
        onChange={setSpecialties}
        max={5}
        error={fields.specialties}
      />
      <FormError error={error} />
      <PrimaryButton type="submit" busy={busy} disabled={!handle || !displayName || !city || specialties.length === 0} className="w-full sm:w-auto">
        {busy ? <TapeSpinner label="Saving" /> : submitLabel}
      </PrimaryButton>
    </form>
  );
}
