"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { TapeSpinner } from "@/components/brand/TapeLoader";
import { FormError, PasswordField, PrimaryButton } from "@/components/studio/fields";
import { toast } from "@/components/ui/toast";

export function ResetForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState<string | null>(null);
  const mismatch = confirm.length > 0 && confirm !== password;

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (mismatch) return;
        setBusy(true);
        setError(null);
        setField(null);
        try {
          await api("/auth/password", { method: "POST", json: { password } });
          toast("Password changed");
          router.replace("/studio");
        } catch (err) {
          if (err instanceof ApiError && err.fields?.password) setField(err.fields.password);
          else setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <PasswordField label="New password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint="At least 8 characters." error={field} />
      <PasswordField label="Type it again" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={mismatch ? "The passwords don't match." : null} />
      <FormError error={error} />
      {error && (
        <Link href="/signin" className="block text-sm font-semibold text-gold-ink hover:underline">
          Request a new reset link
        </Link>
      )}
      <PrimaryButton type="submit" busy={busy} disabled={password.length < 8 || confirm !== password} className="w-full">
        {busy ? <TapeSpinner label="Saving" /> : "Save new password"}
      </PrimaryButton>
    </form>
  );
}
