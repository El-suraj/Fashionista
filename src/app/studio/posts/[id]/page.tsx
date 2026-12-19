import type { Metadata } from "next";
import { Suspense } from "react";
import { StudioLoading } from "@/components/studio/StudioGate";
import { PostEditor } from "./PostEditor";

export const metadata: Metadata = { title: "Edit post", robots: { index: false } };

export default function EditPostPage({ params }: PageProps<"/studio/posts/[id]">) {
  return (
    <Suspense fallback={<StudioLoading label="Opening your post" />}>
      <PostEditor params={params} />
    </Suspense>
  );
}
