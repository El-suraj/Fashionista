import type { Metadata } from "next";
import { Suspense } from "react";
import { StudioLoading } from "@/components/studio/StudioGate";
import { StudioHome } from "./StudioHome";

export const metadata: Metadata = { title: "Your studio", robots: { index: false } };

export default function StudioPage() {
  return (
    <Suspense fallback={<StudioLoading />}>
      <StudioHome />
    </Suspense>
  );
}
