"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="flex flex-col items-center px-8 pt-24 text-center">
      <h1 className="font-display text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-sm text-ink-2">Please check your connection and try again.</p>
      <button type="button" onClick={() => retry()} className="mt-6 h-11 rounded-full bg-primary px-6 text-sm font-semibold text-on-primary">
        Try again
      </button>
    </div>
  );
}
