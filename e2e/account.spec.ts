// Account settings: makers and staff change their password from the profile page.
//
// Each test makes its own throwaway account in the TEST project (confirmed, so no email
// is sent) and deletes it afterwards, so the shared demo accounts keep their passwords.
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { e2eEnv } from "./env";
import { testDb } from "./helpers";

const env = e2eEnv();
const OLD = "first-Password-1";
const NEW = "second-Password-2";

function admin() {
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function throwawayAccount() {
  const email = `e2e-account-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  const { data, error } = await admin().auth.admin.createUser({ email, password: OLD, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("createUser returned no user");
  const userId = data.user.id;
  return {
    email,
    userId,
    /** Leave the page first: a signed-in page that is still open would make its account row again. */
    async remove(page: Page) {
      await page.goto("about:blank");
      await page.context().clearCookies();
      await admin().auth.admin.deleteUser(userId);
      const sql = testDb();
      try {
        await sql`delete from accounts where auth_user_id = ${userId}`;
        await sql`delete from accounts where email like 'e2e-account-%' and auth_user_id not in (select id from auth.users)`;
      } finally {
        await sql.end();
      }
    },
  };
}

async function signInWith(page: Page, email: string, password: string) {
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function signOut(page: Page) {
  await page.goto("/studio/profile");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL((u) => u.pathname === "/signin");
}

async function changePassword(page: Page) {
  const account = page.getByRole("region", { name: "Account" });
  await account.getByRole("button", { name: "Change password" }).click();
  const form = page.getByRole("form", { name: "Change password" });
  const save = form.getByRole("button", { name: "Save new password" });

  // Nothing can be saved until both new passwords match.
  await form.getByLabel("Current password").fill(OLD);
  await form.getByLabel("New password", { exact: true }).fill(NEW);
  await form.getByLabel("Type the new password again").fill("something-else-3");
  await expect(form.getByText("The passwords don't match.")).toBeVisible();
  await expect(save).toBeDisabled();

  // A wrong current password is refused, on that field.
  await form.getByLabel("Current password").fill("not-my-password");
  await form.getByLabel("Type the new password again").fill(NEW);
  await save.click();
  await expect(form.getByText("That isn't your current password.")).toBeVisible();

  await form.getByLabel("Current password").fill(OLD);
  await save.click();
  await expect(page.getByText("Password changed").first()).toBeVisible();
  await expect(form).toHaveCount(0);
  await expect(account.getByRole("button", { name: "Change password" })).toBeVisible();
}

/** The old password no longer works; the new one does. */
async function onlyNewPasswordWorks(page: Page, email: string, landsOn: string) {
  await signOut(page);
  await signInWith(page, email, OLD);
  await expect(page.getByText("That email and password don't match.", { exact: false })).toBeVisible();
  await signInWith(page, email, NEW);
  await page.waitForURL((u) => u.pathname === landsOn, { timeout: 60_000 });
}

test("a maker changes their password from the profile page", async ({ page }) => {
  const acct = await throwawayAccount();
  try {
    await signInWith(page, acct.email, OLD);
    await page.waitForURL((u) => u.pathname === "/studio", { timeout: 60_000 });
    await page.goto("/studio/profile");
    await expect(page.getByRole("heading", { name: "Profile & verification" })).toBeVisible();
    await page.getByRole("region", { name: "Account" }).scrollIntoViewIfNeeded();

    await changePassword(page);
    await page.getByRole("region", { name: "Account" }).screenshot({ path: "test-results/account/maker-account.png" });
    await onlyNewPasswordWorks(page, acct.email, "/studio");
  } finally {
    await acct.remove(page);
  }
});

test("staff reach Account from the review desk and change their password", async ({ page }) => {
  const acct = await throwawayAccount();
  try {
    await signInWith(page, acct.email, OLD);
    await page.waitForURL((u) => u.pathname === "/studio", { timeout: 60_000 });
    const sql = testDb();
    try {
      await sql`update accounts set role = 'moderator' where auth_user_id = ${acct.userId}`;
    } finally {
      await sql.end();
    }

    await page.goto("/moderation");
    await page.getByRole("link", { name: "Account", exact: true }).click();
    await page.waitForURL((u) => u.pathname === "/studio/profile");
    await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
    // Staff see only the account settings: no phone check or maker page.
    await expect(page.getByRole("region", { name: "Verification" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Your page" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Back to the review desk" })).toBeVisible();

    await page.getByRole("region", { name: "Account" }).getByRole("button", { name: "Change password" }).click();
    await page.screenshot({ path: "test-results/account/staff-form.png", fullPage: true });
    await page.getByRole("form", { name: "Change password" }).getByRole("button", { name: "Cancel" }).click();

    await changePassword(page);
    await onlyNewPasswordWorks(page, acct.email, "/moderation");
  } finally {
    await acct.remove(page);
  }
});
