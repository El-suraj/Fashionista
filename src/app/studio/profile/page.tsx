import type { Metadata } from "next";
import { Suspense } from "react";
import { StudioLoading } from "@/components/studio/StudioGate";
import { ProfileSettings } from "./ProfileSettings";

export const metadata: Metadata = { title: "Profile & verification", robots: { index: false } };

export default function StudioProfilePage() {
  return (
    <Suspense fallback={<StudioLoading />}>
      <ProfileSettings />
    </Suspense>
  );
}
