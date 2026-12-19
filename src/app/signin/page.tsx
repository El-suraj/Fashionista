import type { Metadata } from "next";
import { HangerMark } from "@/components/brand/Logo";
import { Column } from "@/components/layout/Column";
import { ChatIcon, CameraIcon, CheckIcon } from "@/components/ui/icons";
import { Suspense } from "react";
import { TapeSpinner } from "@/components/brand/TapeLoader";
import { AuthForm } from "./AuthForm";
import { LinkNotice } from "./LinkNotice";

export const metadata: Metadata = {
  title: "For makers — sign in",
  description: "Tailors, designers, embroiderers and pattern makers: sign in with your email to share your work.",
  robots: { index: false },
};

const POINTS = [
  { icon: CameraIcon, tone: "bg-magenta-soft text-magenta-ink", text: "Post your looks with photos, a price and what the price covers." },
  { icon: ChatIcon, tone: "bg-emerald-soft text-emerald-ink", text: "Shoppers contact you directly on WhatsApp, by phone or on Instagram." },
  { icon: CheckIcon, tone: "bg-indigo-soft text-indigo-ink", text: "Verify your phone once to go live. The number stays private; your page only says “Phone verified”." },
];

export default function SignInPage() {
  return (
    <Column className="lg:pt-10">
      <div className="overflow-hidden lg:rounded-3xl lg:border lg:border-line">
        <div aria-hidden="true" className="selvedge h-3" />
        <div className="px-6 pt-8 pb-10">
          <HangerMark size={44} className="text-primary" />
          <h1 className="mt-4 font-display text-[2rem] leading-[1.1] font-bold text-ink">Show your work on Fashionista</h1>
          <p className="mt-2 text-[15px] text-ink-2">For tailors, designers, embroiderers and pattern makers. Shoppers browse without an account.</p>

          <ul className="mt-6 space-y-3">
            {POINTS.map(({ icon: Icon, tone, text }) => (
              <li key={text} className="flex items-start gap-3 text-sm text-ink-2">
                <span className={`grid size-9 shrink-0 place-items-center rounded-full ${tone}`}>
                  <Icon size={18} />
                </span>
                <span className="pt-2">{text}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8 border-t border-line pt-6">
            <Suspense
              fallback={
                <div className="flex justify-center py-10">
                  <TapeSpinner label="Loading" />
                </div>
              }
            >
              <LinkNotice />
              <AuthForm />
            </Suspense>
          </div>
        </div>
      </div>
    </Column>
  );
}
