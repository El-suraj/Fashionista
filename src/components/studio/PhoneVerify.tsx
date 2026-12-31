"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { spacedPhone } from "@/lib/format";
import type { Me } from "@/lib/studio";
import { TapeSpinner } from "@/components/brand/TapeLoader";
import { CheckIcon, WhatsAppIcon } from "@/components/ui/icons";
import { toast } from "@/components/ui/toast";
import { FormError, PrimaryButton, QuietButton, TextField } from "./fields";

/** A WhatsApp check waiting for the maker to send the code (and for staff to confirm it). */
interface WhatsAppCheck {
  phone: string;
  code: string;
  number: string;
  link: string;
  /** Meta's Cloud API confirms it within seconds; otherwise our team does. */
  auto?: boolean;
}

/** How long the page keeps checking by itself after the code is shown. */
const WATCH_MINUTES = 15;

/**
 * Tier 1 verification. The number is never shown publicly. Two ways, chosen by the server:
 *   code      we text a 6-digit code and the maker types it in.
 *   whatsapp  the maker sends us a code on WhatsApp (free to run). It's confirmed automatically when
 *             the WhatsApp Cloud API is connected (the page notices by itself), otherwise by our team.
 */
export function PhoneVerify({ me, onVerified }: { me: Me; onVerified: () => void | Promise<void> }) {
  const [changing, setChanging] = useState(false);
  const [mode, setMode] = useState<"code" | "whatsapp" | "off" | null>(null);
  const [step, setStep] = useState<"phone" | "code" | "whatsapp">("phone");
  const [check, setCheck] = useState<WhatsAppCheck | null>(null);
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

  const open = !me.phoneVerified || changing;
  useEffect(() => {
    if (!open || mode) return;
    let alive = true;
    api<{ mode: "code" | "whatsapp" | "off"; pending: WhatsAppCheck | null }>("/me/phone/code")
      .then((r) => {
        if (!alive) return;
        setMode(r.mode);
        if (r.pending) {
          setCheck(r.pending);
          setStep("whatsapp");
        }
      })
      .catch(() => alive && setMode("code")); // the form still works; errors show on submit
    return () => {
      alive = false;
    };
  }, [open, mode, me.phoneVerified]);

  /** Has the WhatsApp check gone through? quiet: polling, so say nothing unless something changed. */
  const checking = useRef(false);
  const checkWhatsApp = useCallback(
    async (quiet: boolean) => {
      if (!check || checking.current) return;
      checking.current = true;
      try {
        const { me: now } = await api<{ me: Me | null }>("/me");
        if (now?.phoneVerified && now.verifiedPhone === check.phone) {
          toast("Phone verified");
          setChanging(false);
          setStep("phone");
          setCheck(null);
          await onVerified();
          return;
        }
        const { pending } = await api<{ pending: WhatsAppCheck | null }>("/me/phone/code");
        if (!pending) {
          setStep("phone");
          setCheck(null);
          setError("This check was turned down or ran out. Start again, and send the code from WhatsApp on the number you enter.");
          return;
        }
        if (!quiet) toast(check.auto ? "Not received yet. Send the code on WhatsApp, then wait a few seconds." : "Not confirmed yet. Our team will get to it soon.");
      } finally {
        checking.current = false;
      }
    },
    [check, onVerified],
  );

  // With automatic checks, watch for the confirmation: every few seconds while the page is visible,
  // and straight away when the maker comes back from WhatsApp.
  useEffect(() => {
    if (step !== "whatsapp" || !check?.auto) return;
    const until = Date.now() + WATCH_MINUTES * 60_000;
    const tick = () => {
      if (document.visibilityState === "visible" && Date.now() < until) checkWhatsApp(true).catch(() => {});
    };
    const timer = setInterval(tick, 4000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [step, check, checkWhatsApp]);

  if (me.phoneVerified && !changing) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-emerald text-white">
            <CheckIcon size={20} />
          </span>
          <div>
            <p className="font-semibold text-ink">Tier 1 complete</p>
            <p className="text-sm text-ink-2">Verified {me.verifiedPhone && spacedPhone(me.verifiedPhone)}. Your page shows &ldquo;Phone verified&rdquo;.</p>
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
          const r = await api<{ phone: string; devMode: boolean; whatsapp: Omit<WhatsAppCheck, "phone"> | null }>("/me/phone/code", {
            method: "POST",
            json: { phone },
          });
          setPhone(r.phone);
          setDevMode(r.devMode);
          if (r.whatsapp) {
            setCheck({ phone: r.phone, ...r.whatsapp });
            setStep("whatsapp");
          } else setStep("code");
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
        hint={
          mode === "whatsapp"
            ? "Next you'll send us a code on WhatsApp from this number. It stays private."
            : "We'll send you a 6-digit code. This number stays private."
        }
        error={fields.phone}
      />
      <FormError error={error} />
      <div className="flex flex-wrap gap-2">
        <PrimaryButton type="submit" busy={busy} disabled={phone.trim().length < 7}>
          {busy ? <TapeSpinner label="Getting your code" /> : mode === "whatsapp" ? "Get my code" : "Send code"}
        </PrimaryButton>
        {changing && (
          <QuietButton type="button" onClick={() => setChanging(false)}>
            Cancel
          </QuietButton>
        )}
      </div>
    </form>
  ) : step === "whatsapp" && check ? (
    <div className="space-y-4">
      <div className="rounded-2xl bg-canvas p-4 ring-1 ring-line">
        <p className="text-sm text-ink-2">
          Send this code to Fashionista on WhatsApp, from WhatsApp on <strong className="text-ink">{spacedPhone(check.phone)}</strong>:
        </p>
        <p className="mt-2 text-[2rem] leading-none font-bold tracking-[0.3em] text-ink tabular-nums" aria-label={`Code ${check.code.split("").join(" ")}`}>
          {check.code}
        </p>
      </div>
      <a
        href={check.link}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-emerald px-5 font-semibold text-white hover:bg-emerald-2"
      >
        <WhatsAppIcon size={20} aria-hidden="true" />
        Open WhatsApp
      </a>
      {check.auto ? (
        <p className="text-sm text-ink-2" aria-live="polite">
          The message is ready in a chat with {spacedPhone(check.number)}; just tap send. This page updates by itself a few seconds after it arrives.
          The code works for 3 days.
        </p>
      ) : (
        <p className="text-sm text-ink-2">
          The message is ready in a chat with {spacedPhone(check.number)}; just tap send. Our team checks it, usually within a day, and this page shows
          &ldquo;Tier 1 complete&rdquo; once they have. The code works for 3 days.
        </p>
      )}
      <FormError error={error} />
      <div className="flex flex-wrap gap-2">
        <QuietButton
          type="button"
          disabled={busy}
          onClick={() => run(() => checkWhatsApp(false))}
        >
          {busy ? <TapeSpinner label="Checking" /> : "Check again"}
        </QuietButton>
        <QuietButton
          type="button"
          onClick={() => {
            setStep("phone");
            setCheck(null);
            setError(null);
          }}
        >
          Use a different number
        </QuietButton>
        {changing && (
          <QuietButton type="button" onClick={() => setChanging(false)}>
            Cancel
          </QuietButton>
        )}
      </div>
    </div>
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
