import type { Metadata } from "next";
import { Column } from "@/components/layout/Column";
import { ResetForm } from "./ResetForm";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default function ResetPasswordPage() {
  return (
    <Column className="lg:pt-10">
      <div className="overflow-hidden lg:rounded-3xl lg:border lg:border-line">
        <div aria-hidden="true" className="selvedge h-3" />
        <div className="px-6 pt-8 pb-10">
          <h1 className="font-display text-[2rem] leading-[1.1] font-bold text-ink">Choose a new password</h1>
          <p className="mt-2 text-[15px] text-ink-2">You&rsquo;ll use it with your email to sign in from now on.</p>
          <div className="mt-8">
            <ResetForm />
          </div>
        </div>
      </div>
    </Column>
  );
}
