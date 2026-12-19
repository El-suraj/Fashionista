import type { Metadata, Viewport } from "next";
import { Bodoni_Moda, Instrument_Sans } from "next/font/google";
import { Suspense } from "react";
import { BottomNav, BottomNavFallback, SideNav, SideNavFallback } from "@/components/nav/BottomNav";
import { ToastHost } from "@/components/ui/toast";
import "./globals.css";

// Bodoni Moda: the classic fashion-magazine Didone, for names, prices and headlines.
// Instrument Sans: a crisp, slightly narrow sans for everything you tap and read.
const bodoni = Bodoni_Moda({ subsets: ["latin"], style: ["normal", "italic"], axes: ["opsz"], variable: "--font-bodoni", display: "swap" });
const instrument = Instrument_Sans({ subsets: ["latin"], variable: "--font-instrument", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { default: "Fashionista — tailors, designers & embroiderers near you", template: "%s · Fashionista" },
  description:
    "Discover looks from Nigerian tailors, fashion designers, embroiderers and pattern makers. See prices, filter by city, and contact the maker directly.",
  applicationName: "Fashionista",
  openGraph: { siteName: "Fashionista", type: "website", locale: "en_NG" },
};

export const viewport: Viewport = {
  themeColor: "#010d1a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-NG" className={`${bodoni.variable} ${instrument.variable} antialiased`}>
      <body className="min-h-dvh bg-surface">
        <a
          href="#main"
          className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-on-primary focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to content
        </a>
        <Suspense fallback={<SideNavFallback />}>
          <SideNav />
        </Suspense>
        <div className="lg:pl-[244px]">
          <main id="main" className="min-h-dvh pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-10">
            {children}
          </main>
        </div>
        <Suspense fallback={<BottomNavFallback />}>
          <BottomNav />
        </Suspense>
        <ToastHost />
      </body>
    </html>
  );
}
