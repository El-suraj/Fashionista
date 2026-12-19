import type { Metadata } from "next";
import { Suspense } from "react";
import { StudioLoading } from "@/components/studio/StudioGate";
import { ReviewDesk } from "./ReviewDesk";

export const metadata: Metadata = { title: "Review desk", robots: { index: false } };

export default function ModerationPage() {
  return (
    <Suspense fallback={<StudioLoading label="Opening the review desk" />}>
      <ReviewDesk />
    </Suspense>
  );
}
