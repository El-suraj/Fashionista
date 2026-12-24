// Release check 1: a shopper filters by category and city, opens a post and enquires.
// Release check 5: a maker's verified (private) phone number never reaches the public.
import { expect, test } from "@playwright/test";
import { AMAKA, testDb, type Db } from "./helpers";

let db: Db;
test.beforeAll(() => {
  db = testDb();
});
test.afterAll(async () => {
  await db.end({ timeout: 5 });
});

test.describe("Release check 1: find and enquire", () => {
  test("Embroidery in Abuja shows only Abuja posts, and Enquire opens WhatsApp with the post link", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("navigation", { name: "Categories" }).getByRole("link", { name: "Embroidery", exact: true }).click();
    await page.waitForURL(/[?&]tab=embroidery/);

    await page.getByRole("button", { name: "Filter by location" }).click();
    const sheet = page.getByRole("dialog", { name: "Location" });
    await sheet.getByLabel("City").fill("Abuja");
    await sheet.getByRole("button", { name: "Apply" }).click();
    await page.waitForURL(/[?&]city=Abuja/);
    await expect(page.getByRole("button", { name: "Location: Abuja. Change" })).toBeVisible();

    const cards = page.locator("article");
    await expect(cards.first()).toBeVisible();
    const n = await cards.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) await expect(cards.nth(i).locator("header")).toContainText("Abuja");

    // Every card is a live embroidery post from Abuja in the database.
    const live = await db<{ heading: string }[]>`
      select l.heading from listings l join listing_tags t on t.listing_id = l.id and t.tag = 'embroidery'
      where l.status = 'published' and l.city_norm = 'abuja'`;
    const headings = new Set(live.map((r) => r.heading));
    for (let i = 0; i < n; i++) expect(headings).toContain(await cards.nth(i).locator("h2").innerText());

    // Open the first post.
    await cards.first().locator("h2 a").click();
    await page.waitForURL(/\/l\/[^/?]+$/);
    const slug = new URL(page.url()).pathname.split("/").pop()!;
    const [l] = await db<{ selling_type: string; whatsapp: string | null }[]>`
      select l.selling_type,
             (select c.value from maker_contacts c where c.maker_id = l.maker_id and c.kind = 'whatsapp' order by c.sort_order limit 1) as whatsapp
      from listings l where l.slug = ${slug}`;
    const readyMade = l.selling_type === "ready_made";

    await page.getByRole("button", { name: readyMade ? "Ask if available" : "Enquire", exact: true }).click();
    const contact = page.getByRole("dialog", { name: readyMade ? "Ask if available" : "Enquire about this look" });
    await expect(contact.getByRole("button", { name: "Copy message and link" })).toBeVisible();

    test.skip(!l.whatsapp, "This maker has no WhatsApp contact");
    const href = (await contact.getByRole("link", { name: "Open WhatsApp" }).getAttribute("href"))!;
    const url = new URL(href);
    expect(url.origin).toBe("https://wa.me");
    expect(url.pathname).toBe(`/${l.whatsapp!.replace(/\D/g, "")}`);
    expect(url.searchParams.get("text")).toContain(`/l/${slug}`);
  });

  test("a ready-made post asks if it's available instead of offering Enquire", async ({ page }) => {
    const [l] = await db<{ slug: string }[]>`
      select slug from listings where status = 'published' and selling_type = 'ready_made' and heading not like 'E2E%' limit 1`;
    expect(l, "the demo data has a live ready-made post").toBeTruthy();

    await page.goto(`/l/${l.slug}`);
    await expect(page.getByRole("button", { name: "Ask if available", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Enquire", exact: true })).toHaveCount(0);
  });
});

test.describe("Release check 5: the verified phone stays private", () => {
  test("Amaka's verified phone is in none of the public pages or API responses", async ({ page }) => {
    const [maker] = await db<{ id: string; verified_phone: string; city: string }[]>`
      select p.id, a.verified_phone, p.city_display as city from maker_profiles p join accounts a on a.id = p.account_id
      where p.handle = ${AMAKA.handle}`;
    const contacts = await db<{ value: string }[]>`select value from maker_contacts where maker_id = ${maker.id}`;
    const last10 = maker.verified_phone.replace(/\D/g, "").slice(-10);
    // The check only means something if the verified number isn't also one of the public contacts.
    expect(contacts.map((c) => c.value.replace(/\D/g, "").slice(-10))).not.toContain(last10);

    const [l] = await db<{ id: string; slug: string }[]>`
      select id, slug from listings where maker_id = ${maker.id} and status = 'published' order by published_at desc limit 1`;

    const pages = [
      "/",
      `/?city=${encodeURIComponent(maker.city)}`,
      `/l/${l.slug}`,
      `/m/${AMAKA.handle}`,
      `/api/v1/feed?city=${encodeURIComponent(maker.city)}`,
      `/api/v1/makers/${AMAKA.handle}`,
      `/api/v1/listings/${l.id}/inquiry`,
    ];
    for (const path of pages) {
      const res = await page.request.get(path);
      expect(res.ok(), `${path} loads`).toBeTruthy();
      const body = (await res.text()).replace(/[\s-]/g, "");
      expect(body.includes(last10), `${path} must not contain the verified phone`).toBe(false);
    }

    // And in the rendered page a shopper sees.
    await page.goto(`/l/${l.slug}`);
    await page.getByRole("button", { name: /^(Enquire|Ask if available)$/ }).click();
    await expect(page.getByRole("link", { name: /Open WhatsApp|Call the maker|Open Instagram/ }).first()).toBeVisible();
    const html = (await page.content()).replace(/[\s-]/g, "");
    expect(html.includes(last10)).toBe(false);
  });
});
