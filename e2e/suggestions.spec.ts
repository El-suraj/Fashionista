// Release check 3b: a guest suggestion shows straight away as "Guest", and the maker can hide it.
import { expect, test } from "@playwright/test";
import { AMAKA, guestPage, runTag, signIn, testDb, type Db } from "./helpers";

let db: Db;
test.beforeAll(() => {
  db = testDb();
});
test.afterAll(async () => {
  await db.end({ timeout: 5 });
});

test.describe("Release check 3b: suggestions", () => {
  test("a guest's suggestion appears as Guest, and disappears once the maker hides it", async ({ page, browser }) => {
    const [l] = await db<{ slug: string }[]>`
      select l.slug from listings l join maker_profiles p on p.id = l.maker_id
      where p.handle = ${AMAKA.handle} and l.status = 'published' and l.heading not like 'E2E%'
      order by l.published_at desc limit 1`;
    const body = `${runTag()} suggestion: try a gold border on the sleeves`;

    // A guest posts it.
    const guest = await guestPage(browser);
    await guest.page.goto(`/l/${l.slug}`);
    await guest.page.getByPlaceholder("Add a suggestion…").fill(body);
    await guest.page.getByRole("button", { name: "Post", exact: true }).click();
    const suggestions = guest.page.getByRole("region", { name: "Suggestions" });
    const item = suggestions.getByRole("listitem").filter({ hasText: body });
    await expect(item).toBeVisible();
    await expect(item).toContainText("Guest");

    // It's there for everyone, not just the writer.
    const other = await guestPage(browser);
    await other.page.goto(`/l/${l.slug}`);
    await expect(other.page.getByText(body)).toBeVisible();

    // The maker hides it from the studio.
    await signIn(page, AMAKA.email);
    await page.getByRole("tab", { name: "Suggestions" }).click();
    const row = page.getByRole("listitem").filter({ hasText: body });
    await row.getByRole("button", { name: "Hide" }).click();
    await expect(row).toHaveCount(0);

    const [s] = await db<{ state: string }[]>`select state from suggestions where body = ${body}`;
    expect(s.state).toBe("hidden");

    // Gone from the public post.
    await other.page.reload();
    await expect(other.page.getByRole("heading", { level: 3, name: "Suggestions" })).toBeVisible();
    await expect(other.page.getByText(body)).toHaveCount(0);
    await guest.page.reload();
    await expect(guest.page.getByText(body)).toHaveCount(0);

    await guest.close();
    await other.close();
  });
});
