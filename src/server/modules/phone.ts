// Tier 1 verification: text a one-time code to the maker's phone, then check it.
// Or, with the free WhatsApp check, the maker sends us a code and staff confirm it.
// The phone stays private; only "Phone verified" is ever shown publicly.
import { and, asc, eq, gt, like, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { accounts, makerProfiles, phoneVerifications } from "../db/schema";
import { AppError, invalid, notFound } from "../errors";
import { normalizePhone } from "../lib/text";
import { rateLimit } from "../lib/rate-limit";
import type { Ctx, PhoneVerifier } from "../ports";
import { maskPhone } from "../phone/console";
import { codeIn } from "../phone/whatsapp-cloud";
import { audit } from "./audit";
import { recordVerifiedPhone, requireModerator, type Actor } from "./makers";

export const CODE_LENGTH = 6;
export const CODE_MINUTES = 10;
export const MAX_TRIES = 5;
/** WhatsApp checks wait for a person on our side, so they last longer than a texted code. */
export const INBOUND_HOURS = 72;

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
  const minutes = verifier.inbound ? INBOUND_HOURS * 60 : CODE_MINUTES;
  const expiresAt = sql`now() + make_interval(mins => ${minutes})`;
  await ctx.db
    .insert(phoneVerifications)
    .values({ accountId: actor.accountId, phone, reference, attempts: 0, expiresAt })
    .onConflictDoUpdate({
      target: phoneVerifications.accountId,
      set: { phone, reference, attempts: 0, expiresAt, createdAt: sql`now()` },
    });

  return {
    phone,
    minutes,
    devMode: verifier.name === "console",
    whatsapp: verifier.inbound ? whatsappStep(verifier.inbound, reference) : undefined,
  };
}

function whatsappStep(inbound: NonNullable<PhoneVerifier["inbound"]>, reference: string) {
  const code = inbound.revealCode(reference);
  if (!code) return undefined;
  return { code, number: inbound.number, link: inbound.link(code), auto: inbound.auto };
}

/**
 * How this server checks phones, and the maker's waiting WhatsApp check if there is one,
 * so the studio can show the same code again after a reload.
 */
export async function phoneCheckStatus(ctx: Ctx, verifier: PhoneVerifier | null, actor: Actor | null) {
  requireAccount(actor);
  const mode = !verifier ? "off" : verifier.inbound ? "whatsapp" : "code";
  if (!verifier?.inbound) return { mode, pending: null };
  const [row] = await ctx.db
    .select({ phone: phoneVerifications.phone, reference: phoneVerifications.reference, expiresAt: phoneVerifications.expiresAt })
    .from(phoneVerifications)
    .where(and(eq(phoneVerifications.accountId, actor.accountId), gt(phoneVerifications.expiresAt, sql`now()`)))
    .limit(1);
  const step = row && whatsappStep(verifier.inbound, row.reference);
  return { mode, pending: step ? { phone: row.phone, expiresAt: row.expiresAt.toISOString(), ...step } : null };
}

/** Step 2: check the code. On success the phone is recorded on the account (Tier 1). */
export async function confirmPhoneVerification(ctx: Ctx, verifier: PhoneVerifier | null, actor: Actor | null, rawPhone: string, code: string) {
  requireAccount(actor);
  if (!verifier) throw new AppError("unavailable", NOT_SWITCHED_ON);
  if (verifier.inbound) {
    throw new AppError("conflict", "Our team confirms WhatsApp checks. Your studio shows \"Phone verified\" once they have.");
  }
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

// ---------------------------------------------------------------------------
// Automatic side of the WhatsApp check (Meta's Cloud API forwards the maker's message)
// ---------------------------------------------------------------------------

export type WhatsAppOutcome =
  /** The message came from the number of a waiting check and held its code: the phone is verified. */
  | { result: "verified"; accountId: string; phone: string }
  /** That number is already verified (a repeat delivery, or the maker sent it twice). Nothing to do. */
  | { result: "already_verified" }
  /** No waiting check for the number the message came from (often: sent from a different phone). */
  | { result: "no_check" }
  /** A waiting check for this number, but the message's code isn't its code (an old code, a typo). */
  | { result: "wrong_code" }
  /** The number is verified on another account. */
  | { result: "taken" }
  /** No 6-digit code in the message: ordinary chat, left for a person to read. */
  | { result: "no_code" }
  /** WhatsApp didn't include the sender's number (a username user), so it can't be matched. Staff confirm it. */
  | { result: "no_number" };

/**
 * A message reached our WhatsApp number. WhatsApp only delivers from a number that passed its own
 * registration, so a message from the number a maker entered, holding that check's code, proves they
 * hold the number: verify it straight away. Safe to call twice with the same message.
 */
export async function confirmFromWhatsApp(ctx: Ctx, verifier: PhoneVerifier | null, msg: { from: string | null; text: string }): Promise<WhatsAppOutcome> {
  if (!verifier?.inbound) throw new AppError("conflict", "WhatsApp checks aren't switched on.");
  const code = codeIn(msg.text, CODE_LENGTH);
  if (!code) return { result: "no_code" };
  if (!msg.from) return { result: "no_number" };
  const phone = normalizePhone(`+${msg.from}`);
  if (!phone) return { result: "no_check" };

  const waiting = await ctx.db
    .select({ accountId: phoneVerifications.accountId, reference: phoneVerifications.reference })
    .from(phoneVerifications)
    .where(and(eq(phoneVerifications.phone, phone), like(phoneVerifications.reference, "wa.%"), gt(phoneVerifications.expiresAt, sql`now()`)));
  if (!waiting.length) {
    const verified = await ctx.db.select({ id: accounts.id }).from(accounts).where(eq(accounts.verifiedPhone, phone)).limit(1);
    return verified.length ? { result: "already_verified" } : { result: "no_check" };
  }

  let match: (typeof waiting)[number] | undefined;
  for (const w of waiting) if (await verifier.confirm(w.reference, code)) match = w;
  if (!match) return { result: "wrong_code" };
  const accountId = match.accountId;

  try {
    await ctx.db.transaction(async (tx) => {
      await recordVerifiedPhone(tx, accountId, phone);
      await tx.delete(phoneVerifications).where(eq(phoneVerifications.accountId, accountId));
      await audit(tx, { actorAccountId: null, action: "phone.verified", entity: "account", entityId: accountId, data: { phone: maskPhone(phone), via: "whatsapp-auto" } });
    });
  } catch (e) {
    if (e instanceof AppError && e.fields?.phone) return { result: "taken" };
    throw e;
  }
  return { result: "verified", accountId, phone };
}

/** What to say back in the chat, if anything. Kept short: it's a WhatsApp message. */
export function whatsappReplyFor(outcome: WhatsAppOutcome): string | null {
  switch (outcome.result) {
    case "verified":
      return "✅ Your phone is verified on Fashionista. Your studio page now shows \"Tier 1 complete\".";
    case "no_check":
      return "We couldn't find a phone check for this number. On Fashionista, enter this same number, then send the new code from this WhatsApp.";
    case "wrong_code":
      return "That code doesn't match your latest phone check. Send the code your Fashionista studio is showing now.";
    case "taken":
      return "This number is already verified on another Fashionista account. Reply here if you need help.";
    case "no_number":
      return "Thanks! Our team will confirm your phone check shortly.";
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Staff side of the WhatsApp check
// ---------------------------------------------------------------------------

/** Waiting WhatsApp checks, oldest first (moderators only). Staff see the full number to compare. */
export async function listPhoneChecks(ctx: Ctx, actor: Actor | null) {
  requireModerator(actor);
  const rows = await ctx.db
    .select({
      accountId: phoneVerifications.accountId,
      phone: phoneVerifications.phone,
      createdAt: phoneVerifications.createdAt,
      expiresAt: phoneVerifications.expiresAt,
      email: accounts.email,
      displayName: makerProfiles.displayName,
      handle: makerProfiles.handle,
    })
    .from(phoneVerifications)
    .innerJoin(accounts, eq(accounts.id, phoneVerifications.accountId))
    .leftJoin(makerProfiles, eq(makerProfiles.accountId, phoneVerifications.accountId))
    .where(and(like(phoneVerifications.reference, "wa.%"), gt(phoneVerifications.expiresAt, sql`now()`)))
    .orderBy(asc(phoneVerifications.createdAt))
    .limit(200);
  return rows.map((r) => ({
    accountId: r.accountId,
    phone: r.phone,
    requestedAt: r.createdAt.toISOString(),
    expiresAt: r.expiresAt.toISOString(),
    email: r.email,
    maker: r.handle ? { handle: r.handle, displayName: r.displayName! } : null,
  }));
}

const staffCode = z.object({ code: z.string().trim().regex(new RegExp(`^\\d{${CODE_LENGTH}}$`), `Enter the ${CODE_LENGTH}-digit code from the message`) });

/**
 * A staff member saw a WhatsApp message from the maker's number and types in the code it held.
 * The code must match, so a check can't be passed without the maker's actual message.
 */
export async function confirmPhoneCheck(ctx: Ctx, verifier: PhoneVerifier | null, actor: Actor | null, accountId: string, raw: unknown) {
  requireModerator(actor);
  if (!verifier?.inbound) throw new AppError("conflict", "WhatsApp checks aren't switched on.");
  const { code } = staffCode.parse(raw);
  if (!z.uuid().safeParse(accountId).success) throw notFound("Check not found");
  await rateLimit(ctx.db, `kyc-staff:account:${actor.accountId}`, 120, 3600);

  const [row] = await ctx.db
    .update(phoneVerifications)
    .set({ attempts: sql`${phoneVerifications.attempts} + 1` })
    .where(and(eq(phoneVerifications.accountId, accountId), like(phoneVerifications.reference, "wa.%")))
    .returning({
      phone: phoneVerifications.phone,
      reference: phoneVerifications.reference,
      attempts: phoneVerifications.attempts,
      expired: sql<boolean>`${phoneVerifications.expiresAt} <= now()`,
    });
  if (!row) throw notFound("This check is no longer waiting. The maker may have started a new one.");
  if (row.expired) throw invalid({ code: "This check has expired. Ask the maker to start a new one." });
  if (row.attempts > MAX_TRIES) throw invalid({ code: "Too many wrong codes. Ask the maker to start a new check." });
  if (!(await verifier.confirm(row.reference, code))) {
    throw invalid({ code: "That isn't the code for this number. Check the message came from this number." });
  }

  await ctx.db.transaction(async (tx) => {
    await recordVerifiedPhone(tx, accountId, row.phone);
    await tx.delete(phoneVerifications).where(eq(phoneVerifications.accountId, accountId));
    await audit(tx, { actorAccountId: actor.accountId, action: "phone.verified", entity: "account", entityId: accountId, data: { phone: maskPhone(row.phone), via: "whatsapp" } });
  });
  return { accountId, phoneVerified: true };
}

/** Staff turn a check down (for example, the message came from a different number). The maker can start again. */
export async function declinePhoneCheck(ctx: Ctx, actor: Actor | null, accountId: string) {
  requireModerator(actor);
  if (!z.uuid().safeParse(accountId).success) throw notFound("Check not found");
  await ctx.db.transaction(async (tx) => {
    const gone = await tx
      .delete(phoneVerifications)
      .where(and(eq(phoneVerifications.accountId, accountId), like(phoneVerifications.reference, "wa.%")))
      .returning({ phone: phoneVerifications.phone });
    if (!gone.length) throw notFound("This check is no longer waiting.");
    await audit(tx, { actorAccountId: actor.accountId, action: "phone.declined", entity: "account", entityId: accountId, data: { phone: maskPhone(gone[0].phone) } });
  });
  return { accountId, declined: true };
}
