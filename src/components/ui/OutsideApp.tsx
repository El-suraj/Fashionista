"use client";

import { useSyncExternalStore, type ReactNode } from "react";

/** The Android app's WebView adds this to its user agent (mobile/App.tsx). */
const APP_MARK = "FashionistaApp/";

const noop = () => () => {};

/**
 * Shows its children everywhere except inside the Fashionista Android app, for things
 * like "Get the app" that make no sense once you're in it. The server render shows them,
 * so the page reads the same without JavaScript.
 */
export function OutsideApp({ children }: { children: ReactNode }) {
  const inApp = useSyncExternalStore(
    noop,
    () => navigator.userAgent.includes(APP_MARK),
    () => false,
  );
  return inApp ? null : <>{children}</>;
}
