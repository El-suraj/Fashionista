// Release check 2: a verified maker publishes a post, edits it, and takes it offline,
// and the public page follows each step.
import { expect, test } from "@playwright/test";
import { AMAKA, expectPhotoReady, fillDetails, guestPage, naira, newDraft, photo, photoInput, runTag, signIn, testDb, type Db } from "./helpers";

let db: Db;
test.beforeAll(() => {
  db = testDb();
});
test.afterAll(async () => {
  await db.end({ timeout: 5 });
});

test.describe("Release check 2: publish, edit, take offline", () => {
  test("a post goes live, shows the new price after an edit, and disappears when taken offline", async ({ page, browser }) => {
    const title = `${runTag()} embroidered kaftan`;
    await signIn(page, AMAKA.email);
    const id = await newDraft(page);

    await photoInput(page).setInputFiles(await photo());
    await expect(page.getByText("Cover", { exact: true })).toBeVisible();
    await expectPhotoReady(page);

    await fillDetails(page, { title, price: "32000", city: "Abuja" });
    await page.getByRole("button", { name: "Put it live" }).click();
    await expect(page.getByText("Your post is live")).toBeVisible();
    await expect(page.getByText("Live", { exact: true })).toBeVisible();

    const [{ slug, status }] = await db<{ slug: string; status: string }[]>`select slug, status from listings where id = ${id}`;
    expect(status).toBe("published");

    // A shopper sees it straight away.
    const shopper = await guestPage(browser);
    await shopper.page.goto(`/l/${slug}`);
    await expect(shopper.page.getByRole("heading", { name: title })).toBeVisible();
    await expect(shopper.page.getByText(naira(32000)).first()).toBeVisible();

    // Edit the price.
    await page.getByLabel("Price (₦)").fill("35000");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Changes saved")).toBeVisible();
    await shopper.page.reload();
    await expect(shopper.page.getByText(naira(35000)).first()).toBeVisible();
    await expect(shopper.page.getByText(naira(32000))).toHaveCount(0);

    // Take it offline: the public link stops working.
    await page.getByRole("button", { name: "Take offline" }).click();
    await expect(page.getByText("Taken offline. It's a draft again.")).toBeVisible();
    await shopper.page.reload();
    await expect(shopper.page.getByText(/We couldn.t find that/)).toBeVisible();
    await expect(shopper.page.getByRole("heading", { name: title })).toHaveCount(0);
    await shopper.close();
  });

  test("a maker credits another maker's design; shoppers see the credit and the post stays the maker's", async ({ page, browser }) => {
    const tag = runTag();
    const title = `${tag} lace bridal set`;
    await signIn(page, AMAKA.email);
    await newDraft(page);
    await photoInput(page).setInputFiles(await photo());
    await expectPhotoReady(page);
    await fillDetails(page, { title, price: "48000", city: "Abuja" });

    await page.getByRole("button", { name: "Credit a designer" }).click();
    const credit = page.getByRole("group", { name: "New design credit" });
    await credit.getByLabel("Design name").fill(`${tag} lace set`);
    const handle = credit.getByLabel("Their Fashionista handle");
    await handle.fill(AMAKA.handle);
    await expect(credit.getByText("That's you. Your own designs don't need a credit.")).toBeVisible();
    await expect(credit.getByRole("button", { name: "Add credit" })).toBeDisabled();
    await handle.fill("@kemi.embroidery");
    await expect(credit.getByText("Credits Kemi Embroidery Studio")).toBeVisible();
    await credit.getByRole("button", { name: "Add credit" }).click();
    await expect(page.getByText(/Original design by\s*Kemi Embroidery Studio/)).toBeVisible();

    await page.getByRole("button", { name: "Put it live" }).click();
    await expect(page.getByText("Your post is live")).toBeVisible();
    const [{ slug }] = await db<{ slug: string }[]>`select slug from listings where heading = ${title}`;

    const shopper = await guestPage(browser);
    await shopper.page.goto(`/l/${slug}`);
    const post = shopper.page.getByRole("article").first();
    await expect(post.getByText(/Original design by/)).toBeVisible();
    await expect(post.getByRole("link", { name: "Kemi Embroidery Studio" })).toHaveAttribute("href", "/m/kemi.embroidery");
    await expect(post.locator("header")).toContainText("Amaka Stitches"); // credit never changes who owns the post
    await shopper.close();
  });

  test("a draft without a photo can't go live", async ({ page }) => {
    await signIn(page, AMAKA.email);
    const id = await newDraft(page);
    await fillDetails(page, { title: `${runTag()} no photo`, price: "20000", city: "Abuja" });
    await page.getByRole("button", { name: "Put it live" }).click();

    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(page.getByText("Draft", { exact: true })).toBeVisible();
    const [{ status }] = await db<{ status: string }[]>`select status from listings where id = ${id}`;
    expect(status).toBe("draft");
  });
});
