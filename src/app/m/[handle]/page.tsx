import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadProfile } from "@/server/public-reads";
import { SPECIALTY_CHIP, SPECIALTY_LABEL } from "@/lib/format";
import type { PublicContactOption, PublicMakerProfile } from "@/lib/types";
import { BackHeader } from "@/components/nav/TopBar";
import { Avatar } from "@/components/ui/Avatar";
import { Cover } from "@/components/maker/Cover";
import {
  CameraIcon,
  CheckIcon,
  GridIcon,
  PhoneIcon,
  PinIcon,
  WhatsAppIcon,
} from "@/components/ui/icons";
import { EmptyState, FeedList } from "@/components/feed/FeedList";
import { GridSkeleton } from "@/components/feed/Skeletons";
import { Column } from "@/components/layout/Column";

export async function generateMetadata({
  params,
}: PageProps<"/m/[handle]">): Promise<Metadata> {
  const { handle } = await params;
  const p = await loadProfile(handle);
  if (!p) return { title: "Maker not found", robots: { index: false } };
  const what =
    p.specialties.map((s) => SPECIALTY_LABEL[s]).join(", ") || "Fashion maker";
  return {
    title: `${p.displayName} (@${p.handle})`,
    description: `${what} in ${p.city}. ${p.postCount} looks on Fashionista.`,
    alternates: { canonical: `/m/${p.handle}` },
    openGraph: {
      type: "profile",
      images: p.banner
        ? [{ url: p.banner.src["1080"] ?? Object.values(p.banner.src)[0] }]
        : p.logo
          ? [{ url: p.logo.src["640"] ?? Object.values(p.logo.src)[0] }]
          : [],
    },
  };
}

export default function MakerPage({ params }: PageProps<"/m/[handle]">) {
  return (
    <Column size="wide" className="lg:pt-6">
      <Suspense
        fallback={
          <>
            <BackHeader title="" />
            <GridSkeleton label="Loading profile…" />
          </>
        }
      >
        <MakerProfile params={params} />
      </Suspense>
    </Column>
  );
}

async function MakerProfile({
  params,
}: {
  params: PageProps<"/m/[handle]">["params"];
}) {
  const { handle } = await params;
  const p = await loadProfile(handle);
  if (!p) notFound();
  return (
    <>
      <div className="lg:hidden">
        <BackHeader title={p.handle} />
      </div>
      <ProfileHeader p={p} />
      <div
        className="flex h-12 items-center justify-center border-t border-line"
        aria-hidden="true"
      >
        <span className="relative flex h-full items-center gap-2 px-6 text-sm font-semibold text-ink">
          <span className="selvedge absolute inset-x-3 top-0 h-1 rounded-b-full" />
          <GridIcon size={18} /> Looks
        </span>
      </div>
      <h2 className="sr-only">Posts</h2>
      <FeedList
        initial={p.listings}
        source={{ kind: "maker", handle: p.handle }}
        layout="grid"
        empty={
          <EmptyState
            title="No posts yet"
            body={`${p.displayName} hasn't shared any looks yet.`}
          />
        }
      />
    </>
  );
}


function ProfileHeader({ p }: { p: PublicMakerProfile }) {
  const links = p.otherLinks.filter((l) => /^https?:\/\//i.test(l.href));
  return (
    <section aria-label="About this maker" className="pb-5">
      <Cover
        banner={p.banner}
        logo={p.logo}
        priority
        className="lg:rounded-2xl"
      />
      <div className="px-4 lg:flex lg:gap-10 lg:px-10">
        {/* relative: keeps the logo circle in front of the cover it overlaps */}
        <div className="relative -mt-11 lg:-mt-16">
          <span className="inline-block rounded-full bg-surface p-1">
            <span className="lg:hidden">
              <Avatar name={p.displayName} logo={p.logo} size={84} ring />
            </span>
            <span className="hidden lg:block">
              <Avatar name={p.displayName} logo={p.logo} size={136} ring />
            </span>
          </span>
        </div>

        <div className="min-w-0 flex-1 lg:pt-4">
          <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-1 lg:mt-0">
            <div>
              <h1 className="font-display text-[1.75rem] leading-tight font-bold lg:text-[2.1rem]">
                {p.displayName}
              </h1>
              <p className="text-sm text-muted">@{p.handle}</p>
            </div>
            <p className="text-sm">
              <span className="text-lg font-bold text-primary">
                {p.postCount}
              </span>{" "}
              {p.postCount === 1 ? "look" : "looks"}
            </p>
          </div>

          {p.specialties.length > 0 && (
            <ul
              className="mt-3 flex flex-wrap gap-1.5"
              aria-label="Specialties"
            >
              {p.specialties.map((s) => (
                <li
                  key={s}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${SPECIALTY_CHIP[s]}`}
                >
                  {SPECIALTY_LABEL[s]}
                </li>
              ))}
            </ul>
          )}

          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
            <li className="flex items-center gap-1">
              <PinIcon size={15} /> {p.city}
            </li>
            {p.phoneVerified && (
              <li className="flex items-center gap-1 text-emerald-ink">
                <CheckIcon size={15} /> Phone verified
              </li>
            )}
            {links.map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  className="font-semibold text-gold-ink hover:underline"
                >
                  {l.label}
                </a>
              </li>
            ))}
          </ul>

          {p.contacts.length > 0 && (
            <ul className="mt-4 flex gap-2 lg:max-w-md" aria-label="Contact">
              {p.contacts.map((c) => (
                <li key={c.kind} className="flex-1">
                  <ContactButton c={c} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

const CONTACT_STYLE = {
  whatsapp: "bg-emerald text-white hover:bg-emerald-2",
  phone: "bg-indigo text-white hover:bg-indigo-2",
  instagram: "bg-magenta-soft text-magenta-ink hover:opacity-90",
} as const;

function ContactButton({ c }: { c: PublicContactOption }) {
  const Icon =
    c.kind === "whatsapp"
      ? WhatsAppIcon
      : c.kind === "phone"
        ? PhoneIcon
        : CameraIcon;
  const external = c.kind !== "phone";
  return (
    <a
      href={c.href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition-colors ${CONTACT_STYLE[c.kind]}`}
    >
      <Icon size={16} />
      {c.label}
    </a>
  );
}
