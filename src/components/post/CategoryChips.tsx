import type { ListingTag, SellingType } from "@/lib/types";

/** Category colours carry meaning and match everywhere: tabs, chips, explore tiles. */
export const CATEGORY_STYLE = {
  ready_made: { label: "Ready-made", chip: "bg-emerald-soft text-emerald-ink", solid: "bg-emerald text-white" },
  made_to_order: { label: "Made to order", chip: "bg-indigo-soft text-indigo-ink", solid: "bg-indigo text-white" },
  embroidery: { label: "Embroidery", chip: "bg-magenta-soft text-magenta-ink", solid: "bg-magenta text-white" },
  sewing_patterns: { label: "Sewing Patterns", chip: "bg-gold-soft text-gold-ink", solid: "bg-gold text-on-primary" },
} as const;

export function CategoryChips({ sellingType, tags }: { sellingType: SellingType | null; tags: ListingTag[] }) {
  const keys = [...(sellingType ? [sellingType] : []), ...tags];
  if (!keys.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Categories">
      {keys.map((k) => (
        <li key={k} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${CATEGORY_STYLE[k].chip}`}>
          {CATEGORY_STYLE[k].label}
        </li>
      ))}
    </ul>
  );
}
