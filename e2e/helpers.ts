import { expect, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";
import { e2eEnv } from "./env";
import { MODERATOR_EMAIL, seedEmail } from "../scripts/seed/data";

const env = e2eEnv();
export const PASSWORD = env.SEED_PASSWORD;
export const AMAKA = { handle: "amaka.stitches", email: seedEmail("amaka.stitches") };
export const MODERATOR = { email: MODERATOR_EMAIL };

/** Direct access to the TEST database, to pick posts and check what the app stored. */
export function testDb() {
  return postgres(env.DATABASE_URL, { max: 2, onnotice: () => {} });
}
export type Db = ReturnType<typeof testDb>;

/** A unique tag for anything a run creates; the prepare step deletes "E2E%" leftovers. */
export const runTag = () => `E2E ${new Date().toISOString().slice(5, 16).replace("T", " ")} ${Math.random().toString(36).slice(2, 6)}`;

export async function signIn(page: Page, email: string, next = "/studio") {
  await page.goto(`/signin?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((u) => u.pathname === next, { timeout: 60_000 });
}

/** A fresh browser context is a fresh guest (its own signed guest cookie). */
export async function guestPage(browser: Browser) {
  const context = await browser.newContext();
  return { page: await context.newPage(), close: () => context.close() };
}

/** A real 1200×1500 JPEG, big enough for the worker's 300 px minimum. */
export async function photo(name = "look.jpg") {
  const buffer = await sharp({ create: { width: 1200, height: 1500, channels: 3, background: { r: 31, g: 58, b: 138 } } })
    .composite([{ input: Buffer.from(`<svg width="1200" height="1500"><rect x="300" y="300" width="600" height="900" rx="80" fill="#e8b23a"/></svg>`) }])
    .jpeg({ quality: 80 })
    .toBuffer();
  return { name, mimeType: "image/jpeg", buffer };
}

/** Says it's a JPEG but isn't one: passes the browser's type check, fails in the worker. */
export function brokenPhoto() {
  return { name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("this is not really a photo ".repeat(400)) };
}

/** A type the app doesn't take at all. */
export function gifFile() {
  return { name: "animation.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a placeholder") };
}

/** Studio → New post. Returns the new draft's id. */
export async function newDraft(page: Page) {
  await page.goto("/studio");
  await page.getByRole("button", { name: /New post/ }).first().click();
  await page.waitForURL(/\/studio\/posts\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Details" })).toBeVisible();
  return page.url().split("/").pop()!;
}

export const photoInput = (page: Page) => page.locator('input[type="file"][accept^="image/"]');
export const videoInput = (page: Page) => page.locator('input[type="file"][accept^="video/"]');
export const photoTiles = (page: Page) => page.locator("section[aria-labelledby='photos-h'] ol > li");

/** Waits until the worker has prepared the photo and the editor shows it. */
export async function expectPhotoReady(page: Page, index = 0) {
  await expect(photoTiles(page).nth(index).locator("img")).toBeVisible({ timeout: 120_000 });
}

export async function fillDetails(page: Page, d: { title: string; price: string; city: string }) {
  await page.getByLabel("Title").fill(d.title);
  await page.getByRole("group", { name: "Is it ready-made or made to order?" }).getByRole("radio", { name: /^Made to order/ }).check();
  await page.getByRole("group", { name: "Price", exact: true }).getByRole("radio", { name: /^Fixed price/ }).check();
  await page.getByLabel("Price (₦)").fill(d.price);
  await page.getByRole("group", { name: "What does the price cover?" }).getByRole("radio").first().check();
  await page.getByLabel("City", { exact: true }).fill(d.city);
}

export const naira = (n: number) => new RegExp(`₦\\s?${n.toLocaleString("en-US")}`);
