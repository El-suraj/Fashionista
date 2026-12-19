import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseAuth } from "@/server/auth";
import { getDb } from "@/server/db/client";
import { safeNext } from "@/server/lib/credentials";
import { ensureAccount } from "@/server/modules/makers";

/**
 * Where email links land (confirm sign-up, reset password). Exchanges the
 * link for a session, then sends the person on to `next`.
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const next = safeNext(url.searchParams.get("next"));
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const supabase = await supabaseAuth();

  const { data, error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      : { data: { user: null }, error: new Error("missing code") };

  if (error || !data.user) {
    // Often the link was opened in another browser: the email is confirmed, but
    // this browser can't finish the sign-in, so ask them to sign in here.
    return NextResponse.redirect(new URL("/signin?notice=link", url.origin));
  }
  await ensureAccount(getDb(), data.user.id, data.user.email ?? null);
  return NextResponse.redirect(new URL(next, url.origin));
}
