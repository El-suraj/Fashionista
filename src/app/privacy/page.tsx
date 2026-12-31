import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { spacedPhone } from "@/lib/format";
import { ChevronLeftIcon } from "@/components/ui/icons";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What Fashionista collects, why, who helps us run the service, how long we keep it, and how to see or delete your information.",
  alternates: { canonical: "/privacy" },
};

/** The date this policy last changed. Update it with every change to the text. */
const UPDATED = "31 December 2026";

/** Same contact settings as the Help page. */
function contacts() {
  const whatsapp = (process.env.SUPPORT_WHATSAPP || process.env.WHATSAPP_VERIFY_NUMBER || "").replace(/\D/g, "");
  const email = process.env.SUPPORT_EMAIL || "";
  return {
    whatsapp: whatsapp.length >= 8 ? { label: spacedPhone(`+${whatsapp}`), href: `https://wa.me/${whatsapp}` } : null,
    email: email.includes("@") ? email : null,
  };
}

export default function PrivacyPage() {
  const c = contacts();
  const reach = (
    <>
      {c.email && (
        <>
          email <a href={`mailto:${c.email}`} className="font-semibold text-gold-ink hover:underline">{c.email}</a>
        </>
      )}
      {c.email && c.whatsapp && " or "}
      {c.whatsapp && (
        <>
          message us on WhatsApp at{" "}
          <a href={c.whatsapp.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-gold-ink hover:underline">
            {c.whatsapp.label}
          </a>
        </>
      )}
      {!c.email && !c.whatsapp && (
        <>
          use the contact details on our <Link href="/help#contact" className="font-semibold text-gold-ink hover:underline">Help page</Link>
        </>
      )}
    </>
  );

  return (
    <div className="mx-auto w-full max-w-[680px] pb-20 lg:pt-6">
      <header className="flex items-center gap-3 px-4 py-3">
        <Link href="/help" aria-label="Back to Help" className="grid size-10 shrink-0 place-items-center rounded-full text-ink hover:bg-raised lg:hidden">
          <ChevronLeftIcon size={24} />
        </Link>
        <h1 className="font-display text-[2rem] leading-tight font-bold text-ink lg:text-[2.5rem]">Privacy policy</h1>
      </header>
      <div aria-hidden="true" className="selvedge mx-4 h-1.5 w-24 rounded-full" />

      <div className="space-y-10 px-4 pt-5 text-[15px] leading-relaxed text-ink-2 [&_strong]:text-ink">
        <p className="text-[17px] text-ink">
          Fashionista is an online showcase for Nigerian tailors, designers, embroiderers and pattern makers. This page explains, in plain
          words, what information we collect, why, who helps us run the service, and what you can ask us to do with it.
        </p>
        <p className="text-sm text-muted">Last updated {UPDATED}.</p>

        <Section id="shoppers" title="If you're browsing">
          <p>
            You don&rsquo;t need an account to browse, like posts, leave suggestions or report a post. To make likes and reports work without
            an account, your browser keeps a <strong>random guest identifier</strong> in a cookie for up to a year. We store only a scrambled
            version of it, so it doesn&rsquo;t identify you. Suggestions you leave are public and appear as &ldquo;Guest&rdquo;.
          </p>
          <p className="mt-3">
            When you contact a maker, WhatsApp, your phone or Instagram opens directly. That conversation is between you and the maker;
            Fashionista doesn&rsquo;t see it.
          </p>
        </Section>

        <Section id="makers" title="If you have a maker account">
          <ul className="space-y-3">
            <Item title="Email and password">
              To sign in and to send account emails, such as confirming your email or resetting your password. Your password is handled by our
              sign-in provider and we never see it.
            </Item>
            <Item title="Your verified phone number">
              Used once to confirm the number is yours (Tier 1), and to stop one number being used on several accounts.{" "}
              <strong>It is never shown publicly</strong>; shoppers only see &ldquo;Phone verified&rdquo;.
            </Item>
            <Item title="Your maker page and posts">
              Your name, handle, city, logo, banner, posts, photos, videos, prices and the contact links you add (such as a WhatsApp number or
              Instagram) are <strong>public</strong>: showing them is what Fashionista is for.
            </Item>
            <Item title="Photos and videos">
              Location data (GPS) is removed from every picture we publish. The file you uploaded is kept privately so we can make new sizes
              of it, and is deleted when you delete the photo.
            </Item>
          </ul>
        </Section>

        <Section id="phone-check" title="The WhatsApp phone check">
          <p>
            To confirm a maker&rsquo;s phone number, the maker sends a short code from WhatsApp on that number to Fashionista&rsquo;s
            WhatsApp number. Meta, which runs WhatsApp, passes the message to us. We check that it came from the number entered and holds
            the right code, then mark the phone as verified. We keep a record that the check passed, with the number partly hidden; we
            don&rsquo;t keep the message text. The chat itself stays in Fashionista&rsquo;s WhatsApp account, as any WhatsApp chat does.
          </p>
        </Section>

        <Section id="safety" title="Keeping the service safe">
          <p>
            To limit spam and abuse, we briefly count requests by internet (IP) address, for example sign-ups and password resets. Those
            counts are deleted within two days. We keep reports, moderation decisions and a log of important account events (such as a
            phone being verified) so the team can review problems.
          </p>
        </Section>

        <Section id="partners" title="Who helps us run Fashionista">
          <p>We don&rsquo;t sell your information, show ads or use advertising trackers. These services process data for us:</p>
          <ul className="mt-3 list-disc space-y-1.5 pl-5">
            <li>
              <strong>Supabase</strong>: our database, sign-in and account emails, and photo storage.
            </li>
            <li>
              <strong>Vercel</strong>: hosts the website.
            </li>
            <li>
              <strong>Cloudflare and Amazon Web Services</strong>: store and prepare videos, if you upload one.
            </li>
            <li>
              <strong>Meta (WhatsApp)</strong>: delivers phone-check messages to us.
            </li>
            <li>
              <strong>Expo</strong>: hosts the download of our Android app.
            </li>
          </ul>
          <p className="mt-3">
            Some of these services store data outside Nigeria. We may also share information if the law requires it, or to protect people
            from fraud or harm.
          </p>
        </Section>

        <Section id="cookies" title="Cookies">
          <p>
            We use only the cookies the service needs: one that keeps you signed in, and the guest identifier described above. No advertising
            or analytics cookies.
          </p>
        </Section>

        <Section id="your-rights" title="Seeing, correcting or deleting your information">
          <p>
            You can change your maker page, posts and photos in your studio at any time. To get a copy of your information, correct it, or
            delete your account with your maker page and posts, {reach}. We reply within 30 days. Deleted posts and photos are removed from the
            site straight away; copies in our backups are removed as those backups expire.
          </p>
          <p className="mt-3">
            Under Nigeria&rsquo;s Data Protection Act you can also object to how we use your information or complain to the Nigeria Data
            Protection Commission.
          </p>
        </Section>

        <Section id="changes" title="Changes to this policy">
          <p>
            If we change this policy, we&rsquo;ll update the date at the top. For important changes, we&rsquo;ll also let makers know in
            their studio.
          </p>
        </Section>

        <Section id="contact" title="Contact">
          <p>Questions about privacy? Please {reach}.</p>
        </Section>
      </div>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-6">
      <h2 id={`${id}-h`} className="mb-3 font-display text-[1.6rem] leading-tight font-bold text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Item({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="rounded-2xl bg-raised p-4 ring-1 ring-line">
      <h3 className="font-semibold text-ink">{title}</h3>
      <p className="mt-1">{children}</p>
    </li>
  );
}
