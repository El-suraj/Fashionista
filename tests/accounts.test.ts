import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/server/errors";
import { createDraft, publishListing } from "@/server/modules/catalog/maker";
import { ensureAccount, getActorByAuthUser, getMe, recordVerifiedPhone, setContacts, upsertProfile } from "@/server/modules/makers";
import { addReadyPhoto, closeDb, completeFields, testCtx, wipe } from "./helpers";

let ctx: Awaited<ReturnType<typeof testCtx>>;
beforeEach(async () => {
  ctx = await testCtx();
  await wipe(ctx.db);
});
afterAll(closeDb);

async function emailOnlyMaker(handle = `mk_${Math.random().toString(36).slice(2, 8)}`) {
  const authUserId = crypto.randomUUID();
  await ensureAccount(ctx.db, authUserId, `${handle}@example.com`);
  let actor = await getActorByAuthUser(ctx.db, authUserId);
  await upsertProfile(ctx, actor, { handle, displayName: "Email Maker", city: "Ibadan", specialties: ["tailor"] });
  actor = await getActorByAuthUser(ctx.db, authUserId);
  await setContacts(ctx, actor, { whatsapp: "08030000001" });
  return { authUserId, actor: (await getActorByAuthUser(ctx.db, authUserId))! };
}

describe("Accounts — email + password sign-in, phone as Tier 1", () => {
  it("first sign-in creates the account once and keeps the email in step", async () => {
    const id = crypto.randomUUID();
    const a = await ensureAccount(ctx.db, id, "ada@example.com");
    const b = await ensureAccount(ctx.db, id, "ada.new@example.com");
    expect(b).toBe(a);
    const me = await getMe(ctx.db, await getActorByAuthUser(ctx.db, id));
    expect(me?.email).toBe("ada.new@example.com");
    expect(me?.tier).toBe(0);
    expect(me?.phoneVerified).toBe(false);
  });

  it("an email-only maker sets up a page and saves drafts, but can't go live before Tier 1", async () => {
    const { actor } = await emailOnlyMaker();
    expect(actor.makerId).toBeTruthy();
    expect(actor.phoneVerified).toBe(false);
    const d = await createDraft(ctx, actor, completeFields);
    await addReadyPhoto(ctx, actor as typeof actor & { makerId: string }, d.id);
    const err = await publishListing(ctx, actor, d.id).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).fields?.phone).toBeTruthy();
    expect((err as AppError).fields?.contact).toBeUndefined();
  });

  it("verifying a phone (Tier 1) unlocks publishing", async () => {
    const { authUserId, actor } = await emailOnlyMaker();
    const d = await createDraft(ctx, actor, completeFields);
    await addReadyPhoto(ctx, actor as typeof actor & { makerId: string }, d.id);
    await recordVerifiedPhone(ctx.db, actor.accountId, "+2348031112222");
    const verified = (await getActorByAuthUser(ctx.db, authUserId))!;
    expect(verified.phoneVerified).toBe(true);
    expect((await getMe(ctx.db, verified))?.tier).toBe(1);
    const live = await publishListing(ctx, verified, d.id);
    expect(live.status).toBe("published");
  });

  it("one verified phone per account", async () => {
    const one = await emailOnlyMaker();
    const two = await emailOnlyMaker();
    await recordVerifiedPhone(ctx.db, one.actor.accountId, "+2348033334444");
    const err = await recordVerifiedPhone(ctx.db, two.actor.accountId, "+2348033334444").catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).fields?.phone).toMatch(/already verified/);
  });
});
