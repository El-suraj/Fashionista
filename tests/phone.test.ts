import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { AppError } from "@/server/errors";
import { getActorByAuthUser } from "@/server/modules/makers";
import {
  confirmFromWhatsApp,
  confirmPhoneCheck,
  confirmPhoneVerification,
  declinePhoneCheck,
  listPhoneChecks,
  MAX_TRIES,
  phoneCheckStatus,
  startPhoneVerification,
  whatsappReplyFor,
} from "@/server/modules/phone";
import { consolePhoneVerifier } from "@/server/phone/console";
import { SmsProviderError, sendchampPhoneVerifier } from "@/server/phone/sendchamp";
import { whatsappPhoneVerifier } from "@/server/phone/whatsapp";
import { codeIn, inboundTexts, sendWhatsAppReply, validMetaSignature } from "@/server/phone/whatsapp-cloud";
import { createHmac } from "node:crypto";
import type { PhoneVerifier } from "@/server/ports";
import { closeDb, makeMaker, makeModerator, testCtx, wipe } from "./helpers";

let ctx: Awaited<ReturnType<typeof testCtx>>;
let sent: { phone: string; code: string }[];
let verifier: PhoneVerifier;
beforeEach(async () => {
  ctx = await testCtx();
  await wipe(ctx.db);
  sent = [];
  verifier = consolePhoneVerifier({ secret: "test-secret-test-secret-test-secret", onCode: (phone, code) => sent.push({ phone, code }) });
});
afterAll(closeDb);

const unverifiedMaker = () => makeMaker(ctx, { phoneVerified: false });
const fieldError = (e: unknown, field: string) => (e instanceof AppError ? e.fields?.[field] : undefined);
const wrong = (code: string) => (code === "000000" ? "111111" : "000000");

async function authUserOf(accountId: string) {
  const rows = await ctx.db.execute<{ auth_user_id: string }>(sql`select auth_user_id from accounts where id = ${accountId}`);
  return rows[0].auth_user_id;
}

describe("Tier 1 phone verification", () => {
  it("sends a code, and the right code verifies the phone and clears the pending code", async () => {
    const actor = await unverifiedMaker();
    const r = await startPhoneVerification(ctx, verifier, actor, "0803 111 2222");
    expect(r).toMatchObject({ phone: "+2348031112222", minutes: 10, devMode: true });
    expect(sent).toHaveLength(1);
    expect(sent[0].phone).toBe("+2348031112222");
    expect(sent[0].code).toMatch(/^\d{6}$/);

    const pending = await ctx.db.execute<{ reference: string }>(sql`select reference from phone_verifications where account_id = ${actor.accountId}`);
    expect(pending[0].reference).not.toContain(sent[0].code); // the code itself is never stored

    await confirmPhoneVerification(ctx, verifier, actor, "08031112222", sent[0].code);
    const after = await getActorByAuthUser(ctx.db, await authUserOf(actor.accountId));
    expect(after?.phoneVerified).toBe(true);
    const left = await ctx.db.execute(sql`select 1 from phone_verifications where account_id = ${actor.accountId}`);
    expect(left).toHaveLength(0);
  });

  it("a wrong code is refused and the phone stays unverified", async () => {
    const actor = await unverifiedMaker();
    await startPhoneVerification(ctx, verifier, actor, "08031112222");
    const err = await confirmPhoneVerification(ctx, verifier, actor, "08031112222", wrong(sent[0].code)).catch((e) => e);
    expect(fieldError(err, "code")).toMatch(/didn't work/);
    const after = await getActorByAuthUser(ctx.db, await authUserOf(actor.accountId));
    expect(after?.phoneVerified).toBe(false);
  });

  it("a new code replaces the old one", async () => {
    const actor = await unverifiedMaker();
    await startPhoneVerification(ctx, verifier, actor, "08031112222");
    await startPhoneVerification(ctx, verifier, actor, "08031112222");
    const [first, second] = sent;
    if (first.code !== second.code) {
      const err = await confirmPhoneVerification(ctx, verifier, actor, "08031112222", first.code).catch((e) => e);
      expect(fieldError(err, "code")).toBeTruthy();
    }
    await confirmPhoneVerification(ctx, verifier, actor, "08031112222", second.code);
  });

  it("the code only works for the number it was sent to", async () => {
    const actor = await unverifiedMaker();
    await startPhoneVerification(ctx, verifier, actor, "08031112222");
    const err = await confirmPhoneVerification(ctx, verifier, actor, "08039998888", sent[0].code).catch((e) => e);
    expect(fieldError(err, "code")).toMatch(/Send a code to this number first/);
  });

  it("an expired code is refused", async () => {
    const actor = await unverifiedMaker();
    await startPhoneVerification(ctx, verifier, actor, "08031112222");
    await ctx.db.execute(sql`update phone_verifications set expires_at = now() - interval '1 minute' where account_id = ${actor.accountId}`);
    const err = await confirmPhoneVerification(ctx, verifier, actor, "08031112222", sent[0].code).catch((e) => e);
    expect(fieldError(err, "code")).toMatch(/expired/);
  });

  it(`after ${MAX_TRIES} wrong tries even the right code needs a new send`, async () => {
    const actor = await unverifiedMaker();
    await startPhoneVerification(ctx, verifier, actor, "08031112222");
    for (let i = 0; i < MAX_TRIES; i++) {
      await confirmPhoneVerification(ctx, verifier, actor, "08031112222", wrong(sent[0].code)).catch(() => {});
    }
    const err = await confirmPhoneVerification(ctx, verifier, actor, "08031112222", sent[0].code).catch((e) => e);
    expect(fieldError(err, "code")).toMatch(/Too many wrong tries/);
  });

  it("a number verified on another account is refused before any code is sent (codes cost money)", async () => {
    const other = await makeMaker(ctx); // verified
    const phone = (await ctx.db.execute<{ verified_phone: string }>(sql`select verified_phone from accounts where id = ${other.accountId}`))[0].verified_phone;
    const actor = await unverifiedMaker();
    const err = await startPhoneVerification(ctx, verifier, actor, phone).catch((e) => e);
    expect(fieldError(err, "phone")).toMatch(/already verified/);
    expect(sent).toHaveLength(0);
  });

  it("an invalid number is refused before sending", async () => {
    const actor = await unverifiedMaker();
    const err = await startPhoneVerification(ctx, verifier, actor, "12345").catch((e) => e);
    expect(fieldError(err, "phone")).toBeTruthy();
    expect(sent).toHaveLength(0);
  });

  it("limits sends to 5 an hour per account", async () => {
    const actor = await unverifiedMaker();
    for (let i = 0; i < 5; i++) await startPhoneVerification(ctx, verifier, actor, "08031112222");
    const err = await startPhoneVerification(ctx, verifier, actor, "08031112222").catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("rate_limited");
    expect(sent).toHaveLength(5);
  });

  it("when the provider fails, the maker gets a plain message and nothing is stored", async () => {
    const actor = await unverifiedMaker();
    const broken: PhoneVerifier = {
      name: "sendchamp",
      send: async () => {
        throw new SmsProviderError("Sendchamp send: HTTP 403 insufficient funds");
      },
      confirm: async () => false,
    };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = await startPhoneVerification(ctx, broken, actor, "08031112222").catch((e) => e);
    quiet.mockRestore();
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("unavailable");
    expect((err as AppError).message).not.toMatch(/funds|Sendchamp/);
    const rows = await ctx.db.execute(sql`select 1 from phone_verifications where account_id = ${actor.accountId}`);
    expect(rows).toHaveLength(0);
  });

  it("with no provider switched on (production without Sendchamp), it says so", async () => {
    const actor = await unverifiedMaker();
    const err = await startPhoneVerification(ctx, null, actor, "08031112222").catch((e) => e);
    expect((err as AppError).code).toBe("unavailable");
  });

  it("needs a signed-in account", async () => {
    const err = await startPhoneVerification(ctx, verifier, null, "08031112222").catch((e) => e);
    expect((err as AppError).code).toBe("unauthenticated");
  });
});

describe("Sendchamp adapter", () => {
  type Call = { url: string; init: RequestInit };
  function fakeFetch(responses: { status: number; body: unknown }[]) {
    const calls: Call[] = [];
    const f = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const r = responses.shift()!;
      return new Response(JSON.stringify(r.body), { status: r.status, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;
    return { f, calls };
  }

  it("sends in Sendchamp's format and returns its reference", async () => {
    const { f, calls } = fakeFetch([{ status: 200, body: { status: "success", data: { reference: "MN-OTP-123", status: "sent" } } }]);
    const v = sendchampPhoneVerifier({ apiKey: "key_123", sender: "Fashionista", fetch: f });
    const r = await v.send({ phone: "+2348031112222", firstName: "Amaka", minutes: 10, length: 6 });
    expect(r.reference).toBe("MN-OTP-123");
    expect(calls[0].url).toBe("https://api.sendchamp.com/api/v1/verification/create");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer key_123");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      channel: "sms",
      sender: "Fashionista",
      token_type: "numeric",
      token_length: 6,
      expiration_time: 10,
      customer_mobile_number: "2348031112222",
      meta_data: { first_name: "Amaka" },
    });
  });

  it("confirm: success is true, a 400 (wrong or expired code) is false, anything else throws", async () => {
    const { f, calls } = fakeFetch([
      { status: 200, body: { status: "success", message: "Confirm verification" } },
      { status: 400, body: { status: "failed", message: "invalid token" } },
      { status: 401, body: { status: "error", message: "Token is invalid" } },
    ]);
    const v = sendchampPhoneVerifier({ apiKey: "key_123", fetch: f });
    expect(await v.confirm("MN-OTP-123", "123456")).toBe(true);
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ verification_reference: "MN-OTP-123", verification_code: "123456" });
    expect(await v.confirm("MN-OTP-123", "000000")).toBe(false);
    await expect(v.confirm("MN-OTP-123", "123456")).rejects.toBeInstanceOf(SmsProviderError);
  });

  it("a failed send (e.g. no balance) throws instead of pretending", async () => {
    const { f } = fakeFetch([{ status: 403, body: { code: 403, error: "insufficient funds", status: "error" } }]);
    const v = sendchampPhoneVerifier({ apiKey: "key_123", fetch: f });
    await expect(v.send({ phone: "+2348031112222", firstName: "Amaka", minutes: 10, length: 6 })).rejects.toThrow(/insufficient funds/);
  });
});

describe("WhatsApp phone check (maker sends the code, staff confirm)", () => {
  const wa = () => whatsappPhoneVerifier({ secret: "test-secret-test-secret-test-secret", number: "+234 801 000 0000" });

  it("gives the maker a code and a WhatsApp link, and shows the same code again later", async () => {
    const actor = await unverifiedMaker();
    const v = wa();
    const r = await startPhoneVerification(ctx, v, actor, "0803 111 2222");
    expect(r.minutes).toBe(72 * 60);
    expect(r.whatsapp?.code).toMatch(/^\d{6}$/);
    expect(r.whatsapp?.number).toBe("+2348010000000");
    expect(r.whatsapp?.link).toBe(`https://wa.me/2348010000000?text=${encodeURIComponent(`Fashionista phone check: ${r.whatsapp?.code}`)}`);

    const pending = await ctx.db.execute<{ reference: string }>(sql`select reference from phone_verifications where account_id = ${actor.accountId}`);
    expect(pending[0].reference).not.toContain(r.whatsapp!.code);

    const status = await phoneCheckStatus(ctx, v, actor);
    expect(status).toMatchObject({ mode: "whatsapp", pending: { phone: "+2348031112222", code: r.whatsapp!.code } });
  });

  it("the maker can't confirm it themselves", async () => {
    const actor = await unverifiedMaker();
    const v = wa();
    const r = await startPhoneVerification(ctx, v, actor, "08031112222");
    const err = await confirmPhoneVerification(ctx, v, actor, "08031112222", r.whatsapp!.code).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("conflict");
  });

  it("staff see the waiting check and verify it with the code from the message", async () => {
    const actor = await unverifiedMaker();
    const staff = await makeModerator(ctx);
    const v = wa();
    const r = await startPhoneVerification(ctx, v, actor, "08031112222");

    const items = await listPhoneChecks(ctx, staff);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ accountId: actor.accountId, phone: "+2348031112222" });

    const bad = await confirmPhoneCheck(ctx, v, staff, actor.accountId, { code: wrong(r.whatsapp!.code) }).catch((e) => e);
    expect(fieldError(bad, "code")).toMatch(/isn't the code/);

    await confirmPhoneCheck(ctx, v, staff, actor.accountId, { code: r.whatsapp!.code });
    const after = await getActorByAuthUser(ctx.db, await authUserOf(actor.accountId));
    expect(after?.phoneVerified).toBe(true);
    expect(await listPhoneChecks(ctx, staff)).toHaveLength(0);
    const audits = await ctx.db.execute(sql`select 1 from audit_events where action = 'phone.verified' and entity_id = ${actor.accountId}`);
    expect(audits).toHaveLength(1);
  });

  it("only staff can list, verify or decline checks", async () => {
    const actor = await unverifiedMaker();
    const other = await unverifiedMaker();
    const v = wa();
    const r = await startPhoneVerification(ctx, v, actor, "08031112222");
    for (const call of [
      () => listPhoneChecks(ctx, other),
      () => confirmPhoneCheck(ctx, v, other, actor.accountId, { code: r.whatsapp!.code }),
      () => declinePhoneCheck(ctx, other, actor.accountId),
    ]) {
      const err = await call().catch((e) => e);
      expect((err as AppError).code).toBe("forbidden");
    }
  });

  it("declining removes the check so the maker starts again", async () => {
    const actor = await unverifiedMaker();
    const staff = await makeModerator(ctx);
    const v = wa();
    await startPhoneVerification(ctx, v, actor, "08031112222");
    await declinePhoneCheck(ctx, staff, actor.accountId);
    expect(await listPhoneChecks(ctx, staff)).toHaveLength(0);
    expect((await phoneCheckStatus(ctx, v, actor)).pending).toBeNull();
  });

  it("an expired check is refused and no longer listed", async () => {
    const actor = await unverifiedMaker();
    const staff = await makeModerator(ctx);
    const v = wa();
    const r = await startPhoneVerification(ctx, v, actor, "08031112222");
    await ctx.db.execute(sql`update phone_verifications set expires_at = now() - interval '1 minute' where account_id = ${actor.accountId}`);
    expect(await listPhoneChecks(ctx, staff)).toHaveLength(0);
    const err = await confirmPhoneCheck(ctx, v, staff, actor.accountId, { code: r.whatsapp!.code }).catch((e) => e);
    expect(fieldError(err, "code")).toMatch(/expired/);
  });

  it("after too many wrong codes even the right one needs a new check", async () => {
    const actor = await unverifiedMaker();
    const staff = await makeModerator(ctx);
    const v = wa();
    const r = await startPhoneVerification(ctx, v, actor, "08031112222");
    for (let i = 0; i < MAX_TRIES; i++) {
      await confirmPhoneCheck(ctx, v, staff, actor.accountId, { code: wrong(r.whatsapp!.code) }).catch(() => {});
    }
    const err = await confirmPhoneCheck(ctx, v, staff, actor.accountId, { code: r.whatsapp!.code }).catch((e) => e);
    expect(fieldError(err, "code")).toMatch(/Too many/);
  });

  it("a number already verified on another account is refused before a check starts", async () => {
    await makeMaker(ctx); // verified on +23480300…; take its number
    const [{ verified_phone }] = await ctx.db.execute<{ verified_phone: string }>(
      sql`select verified_phone from accounts where verified_phone is not null limit 1`,
    );
    const actor = await unverifiedMaker();
    const err = await startPhoneVerification(ctx, wa(), actor, verified_phone).catch((e) => e);
    expect(fieldError(err, "phone")).toMatch(/already verified/);
  });
});

describe("Automatic WhatsApp check (Meta's Cloud API forwards the message)", () => {
  const wa = () => whatsappPhoneVerifier({ secret: "test-secret-test-secret-test-secret", number: "+234 801 000 0000", auto: true });
  const msg = (from: string | null, text: string) => ({ from, text });
  const verifiedPhone = async (accountId: string) =>
    (await ctx.db.execute<{ verified_phone: string | null }>(sql`select verified_phone from accounts where id = ${accountId}`))[0].verified_phone;

  it("tells the studio the check is automatic", async () => {
    const actor = await unverifiedMaker();
    const r = await startPhoneVerification(ctx, wa(), actor, "08031112222");
    expect(r.whatsapp?.auto).toBe(true);
    expect((await phoneCheckStatus(ctx, wa(), actor)).pending).toMatchObject({ auto: true });
  });

  it("a message from the maker's number with the code verifies them at once, and a repeat is harmless", async () => {
    const actor = await unverifiedMaker();
    const v = wa();
    const r = await startPhoneVerification(ctx, v, actor, "0803 111 2222");
    const out = await confirmFromWhatsApp(ctx, v, msg("2348031112222", `Fashionista phone check: ${r.whatsapp!.code}`));
    expect(out).toEqual({ result: "verified", accountId: actor.accountId, phone: "+2348031112222" });
    expect(await verifiedPhone(actor.accountId)).toBe("+2348031112222");
    expect(await ctx.db.execute(sql`select 1 from phone_verifications where account_id = ${actor.accountId}`)).toHaveLength(0);
    const audits = await ctx.db.execute<{ data: { via: string } }>(sql`select data from audit_events where action = 'phone.verified' and entity_id = ${actor.accountId}`);
    expect(audits[0].data.via).toBe("whatsapp-auto");

    // Meta retries deliveries: the same message again changes nothing and gets no reply.
    const again = await confirmFromWhatsApp(ctx, v, msg("2348031112222", `Fashionista phone check: ${r.whatsapp!.code}`));
    expect(again).toEqual({ result: "already_verified" });
    expect(whatsappReplyFor(again)).toBeNull();
  });

  it("the right code from a different number does not verify (it must come from the number entered)", async () => {
    const actor = await unverifiedMaker();
    const v = wa();
    const r = await startPhoneVerification(ctx, v, actor, "08031112222");
    const out = await confirmFromWhatsApp(ctx, v, msg("2348039998888", `Fashionista phone check: ${r.whatsapp!.code}`));
    expect(out.result).toBe("no_check");
    expect(await verifiedPhone(actor.accountId)).toBeNull();
    expect(whatsappReplyFor(out)).toMatch(/same number/);
  });

  it("the maker's number with a wrong or old code does not verify", async () => {
    const actor = await unverifiedMaker();
    const v = wa();
    const r = await startPhoneVerification(ctx, v, actor, "08031112222");
    const out = await confirmFromWhatsApp(ctx, v, msg("2348031112222", `Fashionista phone check: ${wrong(r.whatsapp!.code)}`));
    expect(out.result).toBe("wrong_code");
    expect(await verifiedPhone(actor.accountId)).toBeNull();
  });

  it("an expired check does not verify", async () => {
    const actor = await unverifiedMaker();
    const v = wa();
    const r = await startPhoneVerification(ctx, v, actor, "08031112222");
    await ctx.db.execute(sql`update phone_verifications set expires_at = now() - interval '1 minute' where account_id = ${actor.accountId}`);
    const out = await confirmFromWhatsApp(ctx, v, msg("2348031112222", r.whatsapp!.code));
    expect(out.result).toBe("no_check");
    expect(await verifiedPhone(actor.accountId)).toBeNull();
  });

  it("with no sender number (a WhatsApp username user) it leaves the check for staff", async () => {
    const actor = await unverifiedMaker();
    const staff = await makeModerator(ctx);
    const v = wa();
    const r = await startPhoneVerification(ctx, v, actor, "08031112222");
    expect((await confirmFromWhatsApp(ctx, v, msg(null, r.whatsapp!.code))).result).toBe("no_number");
    expect(await listPhoneChecks(ctx, staff)).toHaveLength(1);
    await confirmPhoneCheck(ctx, v, staff, actor.accountId, { code: r.whatsapp!.code }); // staff can still confirm
    expect(await verifiedPhone(actor.accountId)).toBe("+2348031112222");
  });

  it("ordinary chat without a code is left alone", async () => {
    const out = await confirmFromWhatsApp(ctx, wa(), msg("2348031112222", "Hello, how do I add photos?"));
    expect(out.result).toBe("no_code");
    expect(whatsappReplyFor(out)).toBeNull();
  });

  it("when two accounts wait on the same number, only the one whose code was sent is verified", async () => {
    const a = await unverifiedMaker();
    const b = await unverifiedMaker();
    const v = wa();
    await startPhoneVerification(ctx, v, a, "08031112222");
    const rb = await startPhoneVerification(ctx, v, b, "08031112222");
    const out = await confirmFromWhatsApp(ctx, v, msg("2348031112222", rb.whatsapp!.code));
    expect(out).toMatchObject({ result: "verified", accountId: b.accountId });
    expect(await verifiedPhone(a.accountId)).toBeNull();
  });

  it("is refused when WhatsApp checks are off", async () => {
    const err = await confirmFromWhatsApp(ctx, verifier, msg("2348031112222", "123456")).catch((e) => e);
    expect((err as AppError).code).toBe("conflict");
  });
});

describe("WhatsApp Cloud API helpers", () => {
  const secret = "app-secret";
  const sign = (body: string) => "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
  const payload = (messages: unknown[]) => ({
    object: "whatsapp_business_account",
    entry: [{ id: "WABA", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "2348010000000", phone_number_id: "PNID" }, messages } }] }],
  });

  it("accepts only Meta's signature of the exact body", () => {
    const body = JSON.stringify(payload([]));
    expect(validMetaSignature(body, sign(body), secret)).toBe(true);
    expect(validMetaSignature(body + " ", sign(body), secret)).toBe(false);
    expect(validMetaSignature(body, sign(body), "other-secret")).toBe(false);
    expect(validMetaSignature(body, null, secret)).toBe(false);
    expect(validMetaSignature(body, "sha256=zz", secret)).toBe(false);
    expect(validMetaSignature(body, sign(body).replace("sha256=", ""), secret)).toBe(false);
  });

  it("reads text messages and skips everything else", () => {
    const texts = inboundTexts(
      payload([
        { from: "2348031112222", id: "wamid.1", timestamp: "1", type: "text", text: { body: "Fashionista phone check: 123456" } },
        { from: "2348031112222", id: "wamid.2", timestamp: "1", type: "image", image: { id: "x" } },
        { from_user_id: "NG.123", id: "wamid.3", timestamp: "1", type: "text", text: { body: "654321" } },
      ]),
    );
    expect(texts).toEqual([
      { id: "wamid.1", from: "2348031112222", text: "Fashionista phone check: 123456", phoneNumberId: "PNID" },
      { id: "wamid.3", from: null, text: "654321", phoneNumberId: "PNID" },
    ]);
    expect(inboundTexts({ object: "page", entry: [] })).toEqual([]);
    expect(inboundTexts(null)).toEqual([]);
    expect(inboundTexts({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "statuses", value: {} }] }] })).toEqual([]);
  });

  it("finds the 6-digit code in a message", () => {
    expect(codeIn("Fashionista phone check: 123456")).toBe("123456");
    expect(codeIn("123456")).toBe("123456");
    expect(codeIn("code 12345")).toBeNull();
    expect(codeIn("call 08031112222")).toBeNull();
    expect(codeIn("no code here")).toBeNull();
  });

  it("replies through the Graph API, and a failed reply never throws", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const ok = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await sendWhatsAppReply({ token: "tok", phoneNumberId: "PNID", to: "2348031112222", text: "hi", fetchImpl: ok });
    expect(calls[0].url).toMatch(/^https:\/\/graph\.facebook\.com\/v\d+\.\d+\/PNID\/messages$/);
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ messaging_product: "whatsapp", to: "2348031112222", type: "text", text: { body: "hi" } });
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer tok");

    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    await expect(sendWhatsAppReply({ token: "tok", phoneNumberId: "PNID", to: "1", text: "hi", fetchImpl: failing })).resolves.toBeUndefined();
    err.mockRestore();
  });
});
