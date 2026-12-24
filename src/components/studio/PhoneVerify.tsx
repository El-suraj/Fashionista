"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Me } from "@/lib/studio";
import { TapeSpinner } from "@/components/brand/TapeLoader";
import { CheckIcon } from "@/components/ui/icons";
import { toast } from "@/components/ui/toast";
import { FormError, PrimaryButton, QuietButton, TextField } from "./fields";

/** Tier 1 verification: confirm a phone number by SMS code. The number is never shown publicly. */
export function PhoneVerify({ me, onVerified }: { me: Me; onVerified: () => void | Promise<void> }) {
  const [changing, setChanging] = useState(false);
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [devMode, setDevMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setFields(e.fields);
      else setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (me.phoneVerified && !changing) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-emerald text-white">
            <CheckIcon size={20} />
          </span>
          <div>
            <p className="font-semibold text-ink">Tier 1 complete</p>
            <p className="text-sm text-ink-2">Verified {me.verifiedPhone}. Your page shows &ldquo;Phone verified&rdquo;.</p>
          </div>
        </div>
        <QuietButton type="button" onClick={() => setChanging(true)}>
          Change number
        </QuietButton>
      </div>
    );
  }

  return step === "phone" ? (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const r = await api<{ phone: string; devMode: boolean }>("/me/phone/code", { method: "POST", json: { phone } });
          setPhone(r.phone);
          setDevMode(r.devMode);
          setStep("code");
        });
      }}
    >
      <TextField
        label="Your phone number"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="0803 000 0000"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        hint="We'll send you a 6-digit code. This number stays private."
        error={fields.phone}
      />
      <FormError error={error} />
      <div className="flex flex-wrap gap-2">
        <PrimaryButton type="submit" busy={busy} disabled={phone.trim().length < 7}>
          {busy ? <TapeSpinner label="Sending code" /> : "Send code"}
        </PrimaryButton>
        {changing && (
          <QuietButton type="button" onClick={() => setChanging(false)}>
            Cancel
          </QuietButton>
        )}
      </div>
    </form>
  ) : (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await api("/me/phone/verify", { method: "POST", json: { phone, code } });
          toast("Phone verified");
          setChanging(false);
          setStep("phone");
          setCode("");
          await onVerified();
        });
      }}
    >
      <TextField
        label={`Code sent to ${phone}`}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        hint="The code works for 10 minutes."
        error={fields.code}
        className="h-12 w-full rounded-xl bg-canvas px-3 text-center text-xl tracking-[0.4em] text-ink ring-1 ring-line outline-none focus:ring-2 focus:ring-focus"
      />
      {devMode && (
        <p role="note" className="rounded-xl bg-gold-soft px-3 py-2.5 text-sm text-gold-ink">
          Development mode: no text was sent. The code is printed in the terminal running the app.
        </p>
      )}
      <FormError error={error} />
      <div className="flex flex-wrap gap-2">
        <PrimaryButton type="submit" busy={busy} disabled={code.length !== 6}>
          {busy ? <TapeSpinner label="Checking code" /> : "Verify phone"}
        </PrimaryButton>
        <QuietButton
          type="button"
          onClick={() => {
            setStep("phone");
            setCode("");
            setError(null);
          }}
        >
          Use a different number
        </QuietButton>
      </div>
    </form>
  );
}
