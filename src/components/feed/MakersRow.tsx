import Link from "next/link";
import type { PublicMakerCard } from "@/lib/types";
import { Avatar } from "@/components/ui/Avatar";

/** Instagram's stories row, for makers: woven ring, first name, newest first. */
export function MakersRow({ makers, label }: { makers: PublicMakerCard[]; label: string }) {
  if (!makers.length) return null;
  return (
    <nav aria-label={label} className="border-b border-line">
      <ul className="no-scrollbar flex gap-3.5 overflow-x-auto px-3 pt-3.5 pb-3">
        {makers.map((m) => (
          <li key={m.handle} className="shrink-0">
            <Link href={`/m/${m.handle}`} className="flex w-[72px] flex-col items-center gap-1.5">
              <Avatar name={m.displayName} logo={m.logo} size={64} ring />
              <span className="w-full truncate text-center text-xs text-ink">{m.displayName.split(" ")[0]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
