"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useMe } from "@/lib/studio";
import { TapeSpinner } from "@/components/brand/TapeLoader";
import { FormError, PasswordField, PrimaryButton, QuietButton, TextField } from "@/components/studio/fields";
import { toast } from "@/components/ui/toast";

type Mode = "signin" | "signup" | "forgot" | "check-confirm" | "check-reset";

function safeNext(raw: string | null) {
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/studio";
}

/** Email + password is how makers sign in. The phone comes later, as Tier 1 verification. */
export function AuthForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const { me, setMe } = useMe();
  const [mode, setMode] = useState<Mode>(params.get("mode") === "signup" ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  const switchTo = (m: Mode) => {
    setMode(m);
    setError(null);
    setFields({});
  };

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

  if (me === undefined) {
    return (
      <div className="flex justify-center py-10">
        <TapeSpinner label="Checking your session" />
      </div>
    );
  }

  if (me) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl bg-canvas p-4 ring-1 ring-line">
          <p className="text-sm text-ink-2">You&rsquo;re signed in as</p>
          <p className="truncate text-lg font-semibold text-ink">{me.email ?? me.profile?.displayName}</p>
        </div>
        <Link
          href={me.role === "moderator" ? "/moderation" : "/studio"}
          className="flex h-12 items-center justify-center rounded-xl bg-primary font-semibold text-on-primary hover:bg-primary-2"
        >
          {me.role === "moderator" ? "Open the review desk" : "Open your studio"}
        </Link>
        <QuietButton
          type="button"
          disabled={busy}
          className="w-full"
          onClick={() =>
            run(async () => {
              await api("/auth/signout", { method: "POST", json: {} });
              setMe(null);
              toast("Signed out");
            })
          }
        >
          Sign out
        </QuietButton>
      </div>
    );
  }

  if (mode === "check-confirm" || mode === "check-reset") {
    return (
      <div className="space-y-4" role="status">
        <div className="rounded-2xl bg-emerald-soft p-5 ring-1 ring-emerald/40">
          <p className="font-display text-xl font-bold text-ink">Check your email</p>
          <p className="mt-1 text-sm text-ink-2">
            {mode === "check-confirm" ? (
              <>
                We sent a confirmation link to <strong className="text-ink">{email}</strong>. Open it on this device to finish
                creating your account.
              </>
            ) : (
              <>
                If <strong className="text-ink">{email}</strong> has an account, a link to choose a new password is on its way.
              </>
            )}
          </p>
        </div>
        <QuietButton type="button" className="w-full" onClick={() => switchTo("signin")}>
          Back to sign in
        </QuietButton>
      </div>
    );
  }

  if (mode === "forgot") {
    return (
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api("/auth/forgot", { method: "POST", json: { email } });
            setMode("check-reset");
          });
        }}
      >
        <div>
          <h2 className="font-display text-2xl font-bold text-ink">Reset your password</h2>
          <p className="mt-1 text-sm text-ink-2">Enter the email you signed up with. We&rsquo;ll send you a link.</p>
        </div>
        <TextField label="Email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} error={fields.email} />
        <FormError error={error} />
        <PrimaryButton type="submit" busy={busy} disabled={!email.includes("@")} className="w-full">
          {busy ? <TapeSpinner label="Sending link" /> : "Send reset link"}
        </PrimaryButton>
        <button type="button" onClick={() => switchTo("signin")} className="h-11 w-full text-sm font-semibold text-ink-2 hover:text-ink">
          Back to sign in
        </button>
      </form>
    );
  }

  const signup = mode === "signup";
  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Sign in or create an account" className="grid grid-cols-2 rounded-xl bg-canvas p-1 ring-1 ring-line">
        {(["signin", "signup"] as const).map((m) => (
          <button
            key={m}
            role="tab"
            type="button"
            aria-selected={mode === m}
            onClick={() => switchTo(m)}
            className={`h-10 rounded-lg text-sm font-semibold transition-colors ${mode === m ? "bg-primary text-on-primary" : "text-ink-2 hover:text-ink"}`}
          >
            {m === "signin" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>

      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const r = await api<{ signedIn: boolean; confirmEmail?: boolean; me?: { role: string } | null }>(signup ? "/auth/signup" : "/auth/signin", {
              method: "POST",
              json: { email, password },
            });
            if (!r.signedIn) {
              setMode("check-confirm");
              return;
            }
            toast(signup ? "Account created" : "Signed in");
            // Staff land on the review desk unless a link asked for somewhere else.
            router.replace(r.me?.role === "moderator" && !params.get("next") ? "/moderation" : next);
          });
        }}
      >
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fields.email}
        />
        <PasswordField
          label="Password"
          autoComplete={signup ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint={signup ? "At least 8 characters." : undefined}
          error={fields.password}
        />
        {!signup && (
          <button type="button" onClick={() => switchTo("forgot")} className="-mt-2 -mb-1 self-start py-1 text-sm font-semibold text-gold-ink hover:underline">
            Forgot password?
          </button>
        )}
        <FormError error={error} />
        <PrimaryButton type="submit" busy={busy} disabled={!email || password.length < (signup ? 8 : 1)} className="w-full">
          {busy ? <TapeSpinner label={signup ? "Creating your account" : "Signing in"} /> : signup ? "Create account" : "Sign in"}
        </PrimaryButton>
        {signup && (
          <p className="text-xs text-muted">
            Next you&rsquo;ll set up your maker page. To put posts live you&rsquo;ll also verify your phone number. It stays private.
          </p>
        )}
      </form>
    </div>
  );
}
