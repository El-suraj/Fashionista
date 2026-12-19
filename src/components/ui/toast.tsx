"use client";

import { useEffect, useState } from "react";

const EVENT = "fx-toast";

/** Show a short, polite status message. Only call after an action actually succeeded. */
export function toast(message: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: message }));
}

export function ToastHost() {
  const [msg, setMsg] = useState<{ text: string; id: number } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setMsg({ text: (e as CustomEvent<string>).detail, id: Date.now() });
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4">
      {msg && (
        <div key={msg.id} className="animate-fade-in rounded-full bg-primary px-4 py-2 text-sm font-medium text-on-primary shadow-lg">
          {msg.text}
        </div>
      )}
    </div>
  );
}
