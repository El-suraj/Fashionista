// Release check 4: five reports from different shoppers hide a post; a moderator restores it
// and the maker is told.
import { expect, test } from "@playwright/test";
import { guestPage, MODERATOR, signIn, testDb, type Db } from "./helpers";

const REPORTS_TO_HIDE = 5;

let db: Db;
test.beforeAll(() => {
  db = testDb();
});
test.afterAll(async () => {
  await db.end({ timeout: 5 });
});

test.describe("Release check 4: reports and review", () => {
  test("five reports hide a post, and a moderator's restore brings it back and notifies the maker", async ({ page, browser }) => {
    // A live demo post with no reports and a title no other post shares.
    const [l] = await db<{ id: string; slug: string; heading: string; maker_id: string }[]>`
      select l.id, l.slug, l.heading, l.maker_id from listings l
      where l.status = 'published' and l.report_count = 0 and l.heading is not null and l.heading not like 'E2E%'
        and (select count(*) from listings o where o.heading = l.heading) = 1
      order by l.published_at asc limit 1`;
    expect(l, "the demo data has a live post with no reports").toBeTruthy();
    const [{ startedAt }] = await db<{ startedAt: Date }[]>`select now() as "startedAt"`; // the database's clock, not this PC's

    for (let i = 1; i <= REPORTS_TO_HIDE; i++) {
      const guest = await guestPage(browser);
      await guest.page.goto(`/l/${l.slug}`);
      await guest.page.getByRole("button", { name: "More options" }).click();
      await guest.page.getByRole("dialog", { name: "Options" }).getByRole("button", { name: "Report" }).click();
      const sheet = guest.page.getByRole("dialog", { name: "Report this post" });
      await sheet.getByRole("radio", { name: "Spam or scam" }).check();
      await sheet.getByRole("button", { name: "Send report" }).click();
      await expect(sheet.getByText("Thanks, the Fashionista team will take a look.")).toBeVisible();
      await guest.close();
    }

    const [after] = await db<{ status: string; report_count: number }[]>`select status, report_count from listings where id = ${l.id}`;
    expect(after.status).toBe("hidden_for_review");

    // Shoppers no longer see it.
    const shopper = await guestPage(browser);
    await shopper.page.goto(`/l/${l.slug}`);
    await expect(shopper.page.getByText("This post isn't available")).toBeVisible();
    await expect(shopper.page.getByRole("button", { name: /^(Enquire|Ask if available)$/ })).toHaveCount(0);

    // A moderator restores it from the review desk.
    await signIn(page, MODERATOR.email, "/moderation");
    await expect(page.getByRole("heading", { name: "Review desk" })).toBeVisible();
    const card = page.getByRole("article", { name: l.heading, exact: true });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Restore post" }).click();
    await card.getByRole("button", { name: "Reviewed: this post follows the guidelines." }).click();
    await card.getByRole("button", { name: "Restore post" }).click();
    await expect(page.getByText("Post restored. The maker has been told.")).toBeVisible();
    await expect(card).toHaveCount(0);

    // Back for shoppers, and the maker has a notice.
    await shopper.page.reload();
    await expect(shopper.page.getByRole("heading", { name: l.heading, exact: true })).toBeVisible();
    const notices = await db<{ kind: string }[]>`
      select kind from maker_notices where listing_id = ${l.id} and maker_id = ${l.maker_id} and created_at >= ${startedAt}`;
    expect(notices.map((n) => n.kind)).toEqual(expect.arrayContaining(["listing_hidden", "listing_restored"]));
    const [restored] = await db<{ status: string; report_count: number }[]>`select status, report_count from listings where id = ${l.id}`;
    expect(restored).toEqual({ status: "published", report_count: 0 });
    await shopper.close();
  });
});
