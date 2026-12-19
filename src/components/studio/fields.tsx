"use client";

import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";

export const inputClass =
  "h-12 w-full rounded-xl bg-canvas px-3 text-[16px] text-ink ring-1 ring-line outline-none placeholder:text-muted focus:ring-2 focus:ring-focus aria-[invalid=true]:ring-coral-ink";

/** Label + control + hint + error, wired together for screen readers. */
export function Field({
  label,
  hint,
  error,
  children,
  optional,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  children: (a: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="flex items-baseline justify-between text-sm font-semibold text-ink">
        {label}
        {optional && <span className="text-xs font-normal text-muted">Optional</span>}
      </label>
      {children({ id, describedBy: [hintId, errId].filter(Boolean).join(" ") || undefined, invalid: !!error })}
      {hint && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} className="text-sm font-medium text-coral-ink">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField({
  label,
  hint,
  error,
  optional,
  ...input
}: { label: string; hint?: ReactNode; error?: string | null; optional?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} hint={hint} error={error} optional={optional}>
      {({ id, describedBy, invalid }) => (
        <input id={id} aria-describedby={describedBy} aria-invalid={invalid} className={inputClass} {...input} />
      )}
    </Field>
  );
}

export function PasswordField({
  label,
  hint,
  error,
  ...input
}: { label: string; hint?: ReactNode; error?: string | null } & InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  return (
    <Field label={label} hint={hint} error={error}>
      {({ id, describedBy, invalid }) => (
        <div className="relative">
          <input
            id={id}
            type={shown ? "text" : "password"}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            className={`${inputClass} pr-16`}
            {...input}
          />
          <button
            type="button"
            onClick={() => setShown((v) => !v)}
            aria-pressed={shown}
            className="absolute inset-y-1 right-1 rounded-lg px-3 text-sm font-semibold text-ink-2 hover:bg-raised"
          >
            {shown ? "Hide" : "Show"}
          </button>
        </div>
      )}
    </Field>
  );
}

/** A form-level error (not tied to one field). */
export function FormError({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="rounded-xl bg-coral-soft px-3 py-2.5 text-sm font-medium text-coral-ink">
      {error}
    </p>
  ) : null;
}

/** Pick one-or-more chips (specialties, tags) as accessible toggle buttons. */
export function ChipPicker<T extends string>({
  label,
  options,
  value,
  onChange,
  max,
  error,
  hint,
}: {
  label: string;
  options: { value: T; label: string; tone?: string }[];
  value: T[];
  onChange: (v: T[]) => void;
  max?: number;
  error?: string | null;
  hint?: string;
}) {
  const id = useId();
  return (
    <fieldset className="space-y-2" aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}>
      <legend className="text-sm font-semibold text-ink">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o.value);
          const full = !on && max != null && value.length >= max;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              disabled={full}
              onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
              className={`h-10 rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-40 ${
                on ? (o.tone ?? "bg-primary text-on-primary") : "bg-canvas text-ink-2 ring-1 ring-line hover:text-ink"
              }`}
            >
              {on && <span aria-hidden="true">✓ </span>}
              {o.label}
            </button>
          );
        })}
      </div>
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="text-sm font-medium text-coral-ink">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** One choice from a few, as large tappable cards (price type, selling type). */
export function ChoiceCards<T extends string>({
  label,
  options,
  value,
  onChange,
  error,
}: {
  label: string;
  options: { value: T; label: string; note?: string }[];
  value: T | null;
  onChange: (v: T) => void;
  error?: string | null;
}) {
  const name = useId();
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-ink">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label
            key={o.value}
            className={`flex cursor-pointer items-start gap-3 rounded-xl p-3 ring-1 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus ${
              value === o.value ? "bg-gold-soft ring-primary" : "bg-canvas ring-line hover:ring-muted"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="mt-0.5 size-4 accent-[var(--color-primary)]"
            />
            <span>
              <span className="block text-sm font-semibold text-ink">{o.label}</span>
              {o.note && <span className="block text-xs text-muted">{o.note}</span>}
            </span>
          </label>
        ))}
      </div>
      {error && <p className="text-sm font-medium text-coral-ink">{error}</p>}
    </fieldset>
  );
}

export function PrimaryButton({ busy, children, className = "", ...b }: { busy?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...b}
      disabled={busy || b.disabled}
      className={`inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-on-primary hover:bg-primary-2 disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export function QuietButton({ children, className = "", ...b }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...b}
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 font-semibold text-ink ring-1 ring-line hover:bg-canvas disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}
