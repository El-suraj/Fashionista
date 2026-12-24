// Tier 1 verification: text a one-time code to the maker's phone, then check it.
// The phone stays private; only "Phone verified" is ever shown publicly.
import { and, eq, ne, sql } from "drizzle-orm";
import { accounts, makerProfiles, phoneVerifications } from "../db/schema";
import { AppError, invalid } from "../errors";
import { normalizePhone } from "../lib/text";
import { rateLimit } from "../lib/rate-limit";
import type { Ctx, PhoneVerifier } from "../ports";
import { maskPhone } from "../phone/console";
import { recordVerifiedPhone, type Actor } from "./makers";

export const CODE_LENGTH = 6;
export const CODE_MINUTES = 10;
export const MAX_TRIES = 5;

const NOT_SWITCHED_ON = "Phone verification isn't switched on yet. Please try again later.";

function requireAccount(actor: Actor | null): asserts actor is Actor {
  if (!actor) throw new AppError("unauthenticated", "Please sign in.");
}

/** Step 1: send a code. Checks everything it can first, because every code sent costs money. */
export async function startPhoneVerification(ctx: Ctx, verifier: PhoneVerifier | null, actor: Actor | null, raw: string) {
  requireAccount(actor);
  if (!verifier) throw new AppError("unavailable", NOT_SWITCHED_ON);
  const phone = normalizePhone(raw);
  if (!phone) throw invalid({ phone: "Enter a valid phone number, e.g. 0803 000 0000" });

  const taken = await ctx.db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.verifiedPhone, phone), ne(accounts.id, actor.accountId)))
    .limit(1);
  if (taken.length) throw invalid({ phone: "That number is already verified on another account." });

  await rateLimit(ctx.db, `kyc:account:${actor.accountId}`, 5, 3600);
  await rateLimit(ctx.db, `kyc:phone:${phone}`, 5, 3600);

  const [profile] = await ctx.db
    .select({ displayName: makerProfiles.displayName })
    .from(makerProfiles)
    .where(eq(makerProfiles.accountId, actor.accountId))
    .limit(1);
  const firstName = profile?.displayName.split(/\s+/)[0] || "there";

  let reference: string;
  try {
    ({ reference } = await verifier.send({ phone, firstName, minutes: CODE_MINUTES, length: CODE_LENGTH }));
  } catch (e) {
    console.error(`[phone] couldn't send a code to ${maskPhone(phone)}: ${e instanceof Error ? e.message : e}`);
    throw new AppError("unavailable", "We couldn't send a code right now. Please try again in a few minutes.");
  }

  // A new code replaces any earlier one for this account.
  const expiresAt = sql`now() + make_interval(mins => ${CODE_MINUTES})`;
  await ctx.db
    .insert(phoneVerifications)
    .values({ accountId: actor.accountId, phone, reference, attempts: 0, expiresAt })
    .onConflictDoUpdate({
      target: phoneVerifications.accountId,
      set: { phone, reference, attempts: 0, expiresAt, createdAt: sql`now()` },
    });

  return { phone, minutes: CODE_MINUTES, devMode: verifier.name === "console" };
}

/** Step 2: check the code. On success the phone is recorded on the account (Tier 1). */
export async function confirmPhoneVerification(ctx: Ctx, verifier: PhoneVerifier | null, actor: Actor | null, rawPhone: string, code: string) {
  requireAccount(actor);
  if (!verifier) throw new AppError("unavailable", NOT_SWITCHED_ON);
  if (!new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code)) throw invalid({ code: `Enter the ${CODE_LENGTH}-digit code` });
  const phone = normalizePhone(rawPhone);
  if (!phone) throw invalid({ phone: "Enter a valid phone number" });
  await rateLimit(ctx.db, `kyc-verify:account:${actor.accountId}`, 10, 3600);

  // Count the try before checking, so parallel guesses can't get past the limit.
  const [row] = await ctx.db
    .update(phoneVerifications)
    .set({ attempts: sql`${phoneVerifications.attempts} + 1` })
    .where(eq(phoneVerifications.accountId, actor.accountId))
    .returning({
      phone: phoneVerifications.phone,
      reference: phoneVerifications.reference,
      attempts: phoneVerifications.attempts,
      expired: sql<boolean>`${phoneVerifications.expiresAt} <= now()`,
    });
  if (!row || row.phone !== phone) throw invalid({ code: "Send a code to this number first." });
  if (row.expired) throw invalid({ code: "That code has expired. Send a new one." });
  if (row.attempts > MAX_TRIES) throw invalid({ code: "Too many wrong tries. Send a new code." });

  let ok: boolean;
  try {
    ok = await verifier.confirm(row.reference, code);
  } catch (e) {
    console.error(`[phone] couldn't check a code for ${maskPhone(phone)}: ${e instanceof Error ? e.message : e}`);
    throw new AppError("unavailable", "We couldn't check the code right now. Please try again in a few minutes.");
  }
  if (!ok) throw invalid({ code: "That code didn't work. Check it or send a new one." });

  await recordVerifiedPhone(ctx.db, actor.accountId, row.phone);
  await ctx.db.delete(phoneVerifications).where(eq(phoneVerifications.accountId, actor.accountId));
  return { phone: row.phone };
}
