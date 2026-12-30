"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { Column } from "@/components/layout/Column";
import { BannerUpload } from "@/components/studio/BannerUpload";
import { ChangePassword } from "@/components/studio/ChangePassword";
import { ContactsForm } from "@/components/studio/ContactsForm";
import { QuietButton } from "@/components/studio/fields";
import { LogoUpload } from "@/components/studio/LogoUpload";
import { PhoneVerify } from "@/components/studio/PhoneVerify";
import { ProfileForm } from "@/components/studio/ProfileForm";
import { Panel, StudioGate } from "@/components/studio/StudioGate";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { toast } from "@/components/ui/toast";

export function ProfileSettings() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <StudioGate>
      {(me, refresh) => {
        // Staff have no maker page or phone check: they only get the account settings.
        const staff = me.role === "moderator";
        return (
          <Column size="feed" className="pb-16 lg:pt-6">
            <header className="flex items-center gap-3 px-4 py-3">
              <Link
                href={staff ? "/moderation" : "/studio"}
                aria-label={staff ? "Back to the review desk" : "Back to your studio"}
                className="grid size-10 place-items-center rounded-full text-ink hover:bg-raised"
              >
                <ChevronLeftIcon size={24} />
              </Link>
              <h1 className="font-display text-2xl font-bold text-ink">{staff ? "Your account" : <>Profile &amp; verification</>}</h1>
            </header>

            <div className="space-y-5 px-4">
              {!staff && (
                <>
                  <Panel id="verify" title="Verification" note="Tier 1: confirm your phone number. You need it to put posts live.">
                    <PhoneVerify me={me} onVerified={refresh} />
                  </Panel>

                  {me.profile && (
                    <Panel id="logo" title="Logo">
                      <LogoUpload me={me} onDone={refresh} />
                    </Panel>
                  )}

                  {me.profile && (
                    <Panel id="banner" title="Banner" note="The wide picture across the top of your page.">
                      <BannerUpload me={me} onDone={refresh} />
                    </Panel>
                  )}

                  <Panel
                    id="page"
                    title="Your page"
                    note={me.profile ? <>Shoppers see this at /m/{me.profile.handle}.</> : "Set up your page first."}
                  >
                    <ProfileForm
                      key={me.profile?.handle ?? "new"}
                      me={me}
                      submitLabel={me.profile ? "Save page" : "Create my page"}
                      onSaved={async () => {
                        toast("Page saved");
                        await refresh();
                      }}
                    />
                  </Panel>

                  {me.profile && (
                    <Panel id="contacts" title="How shoppers reach you" note="Shown on your page and posts.">
                      <ContactsForm
                        me={me}
                        onSaved={async () => {
                          toast("Contacts saved");
                          await refresh();
                        }}
                      />
                    </Panel>
                  )}
                </>
              )}

              <Panel id="account" title="Account">
                <dl className="space-y-1 text-sm">
                  <dt className="text-muted">Signed in with</dt>
                  <dd className="font-semibold break-all text-ink">{me.email ?? "—"}</dd>
                </dl>
                <div className="mt-5 border-t border-line pt-5">
                  <h3 className="font-semibold text-ink">Password</h3>
                  <div className="mt-3">
                    <ChangePassword email={me.email} />
                  </div>
                </div>
                <QuietButton
                  type="button"
                  disabled={signingOut}
                  className="mt-5"
                  onClick={async () => {
                    setSigningOut(true);
                    await api("/auth/signout", { method: "POST", json: {} }).catch(() => {});
                    toast("Signed out");
                    router.replace("/signin");
                  }}
                >
                  Sign out
                </QuietButton>
                {!staff && (
                  <p className="mt-5 text-sm text-ink-2">
                    Questions about posting, prices or verification?{" "}
                    <Link href="/help#makers" className="font-semibold text-gold-ink hover:underline">
                      Read Help &amp; support
                    </Link>
                  </p>
                )}
              </Panel>
            </div>
          </Column>
        );
      }}
    </StudioGate>
  );
}
