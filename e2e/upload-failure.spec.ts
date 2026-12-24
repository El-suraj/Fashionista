// Release check 3: when a photo upload fails, the maker sees a clear message and keeps the draft.
import { expect, test } from "@playwright/test";
import { AMAKA, brokenPhoto, expectPhotoReady, gifFile, newDraft, photo, photoInput, photoTiles, runTag, signIn, testDb, type Db } from "./helpers";

let db: Db;
test.beforeAll(() => {
  db = testDb();
});
test.afterAll(async () => {
  await db.end({ timeout: 5 });
});

test.describe("Release check 3: upload failure keeps the draft", () => {
  test("a dropped connection, a broken file and a wrong file type each explain themselves, and the draft survives", async ({ page }) => {
    const title = `${runTag()} upload failure`;
    await signIn(page, AMAKA.email);
    const id = await newDraft(page);
    await page.getByLabel("Title").fill(title);
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved")).toBeVisible();

    // 1. The connection drops while the photo is on its way to storage.
    await page.route("**/storage/v1/object/upload/sign/**", (route) => route.abort("internetdisconnected"));
    await photoInput(page).setInputFiles(await photo("dropped.jpg"));
    await expect(page.getByText("The upload was interrupted. Check your connection and try again.")).toBeVisible();
    await page.getByRole("button", { name: "Dismiss" }).click();
    await page.unroute("**/storage/v1/object/upload/sign/**");

    // 2. A file that claims to be a JPEG but isn't: the worker rejects it and says why.
    await photoInput(page).setInputFiles(brokenPhoto());
    const failed = photoTiles(page).filter({ hasText: "This file isn't a supported image." });
    await expect(failed).toBeVisible({ timeout: 120_000 });
    await expect(failed.getByRole("button", { name: "Try again" })).toBeVisible();

    // 3. A file type the app doesn't take never leaves the browser.
    await photoInput(page).setInputFiles(gifFile());
    await expect(page.getByText("animation.gif: use a JPEG, PNG or WebP photo.")).toBeVisible();

    // The draft is still there, title intact, after a reload.
    await page.reload();
    await expect(page.getByLabel("Title")).toHaveValue(title);
    const [l] = await db<{ status: string; heading: string }[]>`select status, heading from listings where id = ${id}`;
    expect(l).toEqual({ status: "draft", heading: title });

    // And the maker can recover: clear the failed photos (the dropped upload is listed too) and add a good one.
    const removes = page.getByRole("button", { name: /^Remove photo/ });
    for (let n = await removes.count(); n > 0; n--) {
      await removes.first().click();
      await expect(removes).toHaveCount(n - 1);
    }
    await photoInput(page).setInputFiles(await photo());
    await expectPhotoReady(page);
  });
});
