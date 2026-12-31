import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { spacedPhone } from "@/lib/format";
import { ChevronLeftIcon, WhatsAppIcon } from "@/components/ui/icons";
import { OutsideApp } from "@/components/ui/OutsideApp";

/** The Android app's download (an APK built on Expo). ANDROID_APP_URL points it at a newer build. */
const ANDROID_APP_URL =
  process.env.ANDROID_APP_URL || "https://expo.dev/artifacts/eas/35ZeNf5btTzEKKtlMJMs_pTzxDpmuinIThFRelRUUvY.apk";

export const metadata: Metadata = {
  title: "Help & support",
  description:
    "How Fashionista works: browse looks from Nigerian tailors, designers, embroiderers and pattern makers, read prices, contact makers, and report a post.",
  alternates: { canonical: "/help" },
};

// One plain-text answer per question: the page shows it and the FAQ structured data repeats it
// word for word, as search engines require.
const FAQ: { q: string; a: string }[] = [
  {
    q: "Is Fashionista free for shoppers?",
    a: "Yes. You can browse every post and maker page without an account, and Fashionista doesn't charge you to contact a maker.",
  },
  {
    q: "How do I pay a maker I found on Fashionista?",
    a: "You pay the maker directly, by whatever method you both agree. Fashionista doesn't take or hold payments.",
  },
  {
    q: "How much do tailors and designers charge?",
    a: "Each maker sets their own prices, and every post shows its price and what it covers. Filter the feed by your city to compare current prices.",
  },
  {
    q: "Can I bring my own fabric?",
    a: "Many makers who sew to order work with your fabric. Look for posts whose price covers sewing only, then confirm with the maker.",
  },
  {
    q: "What does “Phone verified” mean?",
    a: "The maker confirmed their phone number with Fashionista before any of their posts could go live. The number itself stays private.",
  },
  {
    q: "Do I need an account to like a post or leave a suggestion?",
    a: "No. Likes and suggestions work without an account, and suggestions appear as “Guest”, so nothing identifies you.",
  },
  {
    q: "How do I report a fake or misleading post?",
    a: "Tap More options (…) on the post, choose Report and pick a reason. When 5 different shoppers report the same post, it is hidden until the Fashionista team reviews it.",
  },
];

const SECTIONS = [
  { id: "how-it-works", label: "How it works" },
  { id: "categories", label: "What you'll find" },
  { id: "prices", label: "Prices" },
  { id: "trust", label: "Safety" },
  { id: "makers", label: "For makers" },
  { id: "questions", label: "Questions" },
  { id: "android", label: "Android app", outsideApp: true },
  { id: "contact", label: "Contact" },
];

const CATEGORIES: { name: string; what: string; covers: string; buy: string }[] = [
  {
    name: "Ready-made",
    what: "Finished pieces you can buy as they are.",
    covers: "The complete garment.",
    buy: "Tap “Ask if available” to check size and stock with the maker.",
  },
  {
    name: "Made to order",
    what: "Styles the maker sews to your measurements.",
    covers: "The complete garment, or sewing only when you bring the fabric.",
    buy: "Tap “Enquire” and agree measurements, fabric and timing.",
  },
  {
    name: "Embroidery",
    what: "Embroidery and design work.",
    covers: "The design or embroidery only.",
    buy: "Ask the maker about fabric, colours and timing.",
  },
  {
    name: "Sewing Patterns",
    what: "Patterns for you or your tailor to sew from.",
    covers: "The pattern only.",
    buy: "Contact the maker to get the pattern.",
  },
];

/** Support contact, from the server's settings. Either may be missing; the section adapts. */
function supportContacts() {
  const whatsapp = process.env.SUPPORT_WHATSAPP || process.env.WHATSAPP_VERIFY_NUMBER || "";
  const digits = whatsapp.replace(/\D/g, "");
  const email = process.env.SUPPORT_EMAIL || "";
  return {
    whatsapp: digits.length >= 8 ? { label: spacedPhone(`+${digits}`), href: `https://wa.me/${digits}` } : null,
    email: email.includes("@") ? email : null,
  };
}

function jsonLd(siteUrl: string, email: string | null) {
  const url = siteUrl.replace(/\/$/, "");
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${url}/#organization`,
        name: "Fashionista",
        url: `${url}/`,
        logo: `${url}/icon.svg`,
        description:
          "An online showcase where Nigerian tailors, fashion designers, embroiderers and pattern makers post their work with prices, and shoppers contact them directly.",
        areaServed: { "@type": "Country", name: "Nigeria" },
        ...(email ? { email } : {}),
      },
      {
        "@type": "WebPage",
        "@id": `${url}/help#webpage`,
        url: `${url}/help`,
        name: "Help & support · Fashionista",
        inLanguage: "en-NG",
        about: { "@id": `${url}/#organization` },
      },
      {
        "@type": "FAQPage",
        "@id": `${url}/help#questions`,
        mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };
}

export default function HelpPage() {
  const contact = supportContacts();
  const data = jsonLd(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000", contact.email);

  return (
    <div className="mx-auto w-full max-w-[680px] pb-20 lg:pt-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />

      <header className="flex items-center gap-3 px-4 py-3">
        <Link href="/" aria-label="Back to the feed" className="grid size-10 shrink-0 place-items-center rounded-full text-ink hover:bg-raised lg:hidden">
          <ChevronLeftIcon size={24} />
        </Link>
        <h1 className="font-display text-[2rem] leading-tight font-bold text-ink lg:text-[2.5rem]">Help &amp; support</h1>
      </header>
      <div aria-hidden="true" className="selvedge mx-4 h-1.5 w-24 rounded-full" />

      <div className="space-y-12 px-4 pt-5">
        <p className="text-[17px] leading-relaxed text-ink">
          Fashionista is an online showcase where Nigerian tailors, fashion designers, embroiderers and pattern makers post their work with
          prices. Shoppers browse for free, without an account, filter by city and category, and contact the maker directly on WhatsApp, by
          phone or on Instagram. Every maker confirms their phone number before a post can go live.
        </p>

        <nav aria-label="On this page">
          <ul className="flex flex-wrap gap-2">
            {SECTIONS.map((s) => {
              const chip = (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="inline-flex h-10 items-center rounded-full px-4 text-sm font-semibold text-ink-2 ring-1 ring-line hover:bg-raised hover:text-ink">
                    {s.label}
                  </a>
                </li>
              );
              return "outsideApp" in s ? <OutsideApp key={s.id}>{chip}</OutsideApp> : chip;
            })}
          </ul>
        </nav>

        <Section id="how-it-works" title="How does Fashionista work?">
          <Steps
            items={[
              <>
                <strong>Browse looks.</strong> Scroll the feed, or filter by city and by category: Ready-made, Embroidery or Sewing Patterns.
                Use <Link href="/search" className="font-semibold text-gold-ink hover:underline">Search</Link> to look for a style, fabric or maker.
              </>,
              <>
                <strong>Check the price.</strong> Each post shows a price and what it covers, such as the complete garment or sewing only.
              </>,
              <>
                <strong>Visit the maker&rsquo;s page.</strong> See their other work, their city and their &ldquo;Phone verified&rdquo; mark.
              </>,
              <>
                <strong>Contact the maker.</strong> Tap &ldquo;Enquire&rdquo; or &ldquo;Ask if available&rdquo; to message them on WhatsApp,
                call them or open their Instagram.
              </>,
              <>
                <strong>Agree the details with the maker.</strong> Fabric, measurements, delivery and payment are between you and the maker.
                Fashionista doesn&rsquo;t take payments.
              </>,
            ]}
          />
        </Section>

        <Section id="categories" title="What can I find on Fashionista?">
          <ul className="grid gap-3 sm:grid-cols-2">
            {CATEGORIES.map((c) => (
              <li key={c.name} className="rounded-2xl bg-raised p-4 ring-1 ring-line">
                <h3 className="font-display text-xl font-bold text-ink">{c.name}</h3>
                <p className="mt-1 text-[15px] text-ink-2">{c.what}</p>
                <dl className="mt-3 space-y-2 text-sm">
                  <div>
                    <dt className="font-semibold text-ink">The price usually covers</dt>
                    <dd className="text-ink-2">{c.covers}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-ink">How you buy</dt>
                    <dd className="text-ink-2">{c.buy}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="prices" title="How are prices shown?">
          <div className="overflow-hidden rounded-2xl ring-1 ring-line">
            <table className="w-full text-left text-[15px]">
              <caption className="sr-only">Price labels on posts and what they mean</caption>
              <thead className="bg-raised text-sm text-ink">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">On the post</th>
                  <th scope="col" className="px-4 py-3 font-semibold">What it means</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-ink-2">
                <PriceRow label="₦45,000" text="A fixed price for what the post describes." />
                <PriceRow label="From ₦20,000" text="The lowest price. The final price depends on fabric, size or detail." />
                <PriceRow label="Price on request" text="The maker prices each job after hearing what you need." />
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[15px] text-ink-2">
            Next to the price, the post says what it covers: the complete garment, sewing only (you bring the fabric), design or embroidery
            only, or the pattern only.
          </p>
        </Section>

        <Section id="right-for-you" title="Is Fashionista right for me?">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-emerald-soft p-4">
              <h3 className="font-semibold text-emerald-ink">Good for</h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[15px] text-ink">
                <li>Finding a tailor, designer or embroiderer in your city by seeing their real work first</li>
                <li>Comparing styles and prices before you message anyone</li>
                <li>Makers who want one page to share their work and prices</li>
              </ul>
            </div>
            <div className="rounded-2xl bg-coral-soft p-4">
              <h3 className="font-semibold text-coral-ink">Not the place for</h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[15px] text-ink">
                <li>Paying online or checking out in the app; you pay the maker directly</li>
                <li>Returns or delivery handled by a platform; you agree these with the maker</li>
                <li>Mass-produced clothing; every post comes from an individual maker</li>
              </ul>
            </div>
          </div>
        </Section>

        <Section id="trust" title="How do I know a maker is real?">
          <ul className="space-y-3 text-[15px] text-ink-2">
            <Point title="Phone verified">
              Every maker confirms a phone number with Fashionista before any post can go live. Shoppers see only the &ldquo;Phone
              verified&rdquo; mark; the number stays private.
            </Point>
            <Point title="Shopper reports">
              Anyone can report a post. When 5 different shoppers report the same post, it is hidden until the Fashionista team reviews it.
              The team aims to decide within 24 hours.
            </Point>
            <Point title="Suggestions">
              Suggestions that 3 shoppers report are hidden while the team takes a look.
            </Point>
            <Point title="Design credit">
              When a maker posts another maker&rsquo;s design, they can credit them, and the post links to that maker&rsquo;s page.
            </Point>
          </ul>
          <p className="mt-4 text-[15px] text-ink-2">
            Before you pay anyone, agree the price, what it covers and the delivery date with the maker, and keep the messages.
          </p>
        </Section>

        <Section id="makers" title="For makers: how do I post my work?">
          <Steps
            items={[
              <>Sign up with your email and create your maker page: your name, city and what you make.</>,
              <>Verify your phone number from your studio&rsquo;s Profile page. The page shows you how, step by step.</>,
              <>Add a post: photos, a title, a price, and what the price covers.</>,
              <>Put it live, then share your page link with your customers.</>,
            ]}
          />
          <Link href="/studio" className="mt-5 inline-flex h-12 items-center rounded-xl bg-primary px-5 font-semibold text-on-primary hover:bg-primary-2">
            Go to your studio
          </Link>
        </Section>

        <Section id="questions" title="Questions people ask">
          <div className="divide-y divide-line">
            {FAQ.map((f) => (
              <div key={f.q} className="py-4 first:pt-0">
                <h3 className="font-semibold text-ink">{f.q}</h3>
                <p className="mt-1 text-[15px] text-ink-2">{f.a}</p>
              </div>
            ))}
          </div>
        </Section>

        <OutsideApp>
          <Section id="android" title="Get the Android app">
            <p className="text-[15px] text-ink-2">
              The Fashionista app for Android phones opens the same feed full screen, with your phone&rsquo;s Back button and sharing. It&rsquo;s
              free and about 33 MB. It isn&rsquo;t on Google Play yet, so you download it here and your phone asks before installing it.
            </p>
            <div className="mt-5">
              <Steps
                items={[
                  <>On your Android phone, tap <strong>Download the app</strong> below.</>,
                  <>Open the downloaded file. If your phone asks, allow your browser to install apps, then tap <strong>Install</strong>.</>,
                  <>Open <strong>Fashionista</strong> from your home screen.</>,
                ]}
              />
            </div>
            <a
              href={ANDROID_APP_URL}
              rel="noopener"
              className="mt-5 inline-flex h-12 items-center rounded-xl bg-primary px-5 font-semibold text-on-primary hover:bg-primary-2"
            >
              Download the app
            </a>
            <p className="mt-3 text-sm text-muted">For Android phones only. On an iPhone, keep using this website.</p>
          </Section>
        </OutsideApp>

        <Section id="contact" title="Contact the team">
          <p className="text-[15px] text-ink-2">
            To report a post, use Report on the post itself: it reaches the team fastest.
            {contact.whatsapp || contact.email ? " For anything else:" : ""}
          </p>
          {(contact.whatsapp || contact.email) && (
            <ul className="mt-4 flex flex-wrap gap-2">
              {contact.whatsapp && (
                <li>
                  <a
                    href={contact.whatsapp.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-12 items-center gap-2 rounded-xl bg-emerald px-5 font-semibold text-white hover:bg-emerald-2"
                  >
                    <WhatsAppIcon size={20} />
                    WhatsApp {contact.whatsapp.label}
                  </a>
                </li>
              )}
              {contact.email && (
                <li>
                  <a href={`mailto:${contact.email}`} className="inline-flex h-12 items-center rounded-xl px-5 font-semibold break-all text-ink ring-1 ring-line hover:bg-raised">
                    {contact.email}
                  </a>
                </li>
              )}
            </ul>
          )}
          <p className="mt-4 text-sm text-muted">
            How we handle your information: <Link href="/privacy" className="font-semibold text-gold-ink hover:underline">Privacy policy</Link>
          </p>
        </Section>
      </div>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-6">
      <h2 id={`${id}-h`} className="mb-4 font-display text-[1.75rem] leading-tight font-bold text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-3">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3 text-[15px] text-ink-2">
          <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-on-primary tabular-nums">
            {i + 1}
          </span>
          <span className="min-w-0 pt-0.5 [&_strong]:text-ink">{item}</span>
        </li>
      ))}
    </ol>
  );
}

function PriceRow({ label, text }: { label: string; text: string }) {
  return (
    <tr>
      <th scope="row" className="px-4 py-3 align-top font-semibold whitespace-nowrap text-gold-ink tabular-nums">
        {label}
      </th>
      <td className="px-4 py-3">{text}</td>
    </tr>
  );
}

function Point({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="rounded-2xl bg-raised p-4 ring-1 ring-line">
      <h3 className="font-semibold text-ink">{title}</h3>
      <p className="mt-1">{children}</p>
    </li>
  );
}
