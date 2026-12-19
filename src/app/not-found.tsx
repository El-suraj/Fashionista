import Link from "next/link";
import { TapeGlyph } from "@/components/brand/TapeLoader";

export default function NotFound() {
  return (
    <div className="flex flex-col items-center px-8 pt-24 text-center">
      <span aria-hidden="true" className="selvedge mb-10 h-1.5 w-24 rounded-full" />
      <TapeGlyph size={36} still />
      <h1 className="mt-6 font-display text-3xl font-bold">We couldn&rsquo;t find that</h1>
      <p className="mt-2 text-sm text-ink-2">The link may be wrong, or the page was taken down.</p>
      <Link href="/" className="mt-6 inline-flex h-11 items-center rounded-full bg-primary px-6 text-sm font-semibold text-on-primary">
        Back to the feed
      </Link>
    </div>
  );
}
