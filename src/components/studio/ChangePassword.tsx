"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { TapeSpinner } from "@/components/brand/TapeLoader";
import { FormError, PasswordField, PrimaryButton, QuietButton } from "./fields";
import { toast } from "@/components/ui/toast";

type Fields = Partial<Record<"currentPassword" | "password", string>>;

/**
 * Account settings: change the password while signed in. Closed by default (most
 * visits aren't for this), and it asks for the current password first.
 */
export function ChangePassword({ email }: { email: string | null }) {
  const [open, setOpen] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Fields>({});
  const mismatch = confirm.length > 0 && confirm !== password;

  const close = () => {
    setOpen(false);
    setCurrent("");
    setPassword("");
    setConfirm("");
    setError(null);
    setFields({});
  };

  if (!open) {
    return (
      <QuietButton type="button" onClick={() => setOpen(true)}>
        Change password
      </QuietButton>
    );
  }

  return (
    <form
      noValidate
      aria-label="Change password"
      className="space-y-4 rounded-xl bg-canvas p-4 ring-1 ring-line"
      onSubmit={async (e) => {
        e.preventDefault();
        if (mismatch) return;
        setBusy(true);
        setError(null);
        setFields({});
        try {
          await api("/auth/password/change", {
            method: "POST",
            json: { currentPassword: current, password },
          });
          toast("Password changed");
          close();
        } catch (err) {
          if (err instanceof ApiError && err.fields && (err.fields.currentPassword || err.fields.password)) {
            setFields({
              currentPassword: err.fields.currentPassword,
              password: err.fields.password,
            });
          } else {
            setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
          }
        } finally {
          setBusy(false);
        }
      }}
    >
      <PasswordField
        label="Current password"
        autoComplete="current-password"
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        error={fields.currentPassword}
        autoFocus
      />
      <PasswordField
        label="New password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        hint="At least 8 characters."
        error={fields.password}
      />
      <PasswordField
        label="Type the new password again"
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        error={mismatch ? "The passwords don't match." : null}
      />
      <p className="text-sm text-ink-2">You stay signed in here. Other phones and computers signed in to this account are signed out within the hour.</p>
      <FormError error={error} />
      <div className="flex flex-wrap gap-2">
        <PrimaryButton type="submit" busy={busy} disabled={!current || password.length < 8 || confirm !== password}>
          {busy ? <TapeSpinner label="Saving" /> : "Save new password"}
        </PrimaryButton>
        <QuietButton type="button" onClick={close} disabled={busy}>
          Cancel
        </QuietButton>
      </div>
      {email &&
        (resetSent ? (
          <p role="status" className="text-sm text-ink-2">
            We&rsquo;ve emailed a reset link to <strong className="break-all text-ink">{email}</strong>. Open it on this device to choose a new
            password.
          </p>
        ) : (
          <button
            type="button"
            disabled={sending}
            className="text-left text-sm font-semibold text-gold-ink hover:underline disabled:opacity-50"
            onClick={async () => {
              setSending(true);
              try {
                await api("/auth/forgot", { method: "POST", json: { email } });
                setResetSent(true);
              } catch (err) {
                setError(err instanceof ApiError ? err.message : "Couldn't send the link. Try again.");
              } finally {
                setSending(false);
              }
            }}
          >
            {sending ? "Sending a reset link…" : "Forgot your current password? Email me a reset link"}
          </button>
        ))}
    </form>
  );
}
