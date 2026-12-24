// Browser tests for the five release checks. They run the built app and the image worker
// against the dedicated TEST Supabase project (see e2e/env.ts).
//   pnpm test:e2e        prepares the test project, builds, then runs the tests
import { defineConfig, devices } from "@playwright/test";
import { checkE2EConfig, E2E_BASE_URL, E2E_PORT, e2eEnv } from "./e2e/env";

try {
  checkE2EConfig();
} catch (e) {
  console.error(`\n${(e as Error).message}\n`);
  process.exit(1);
}
const env = { ...(process.env as Record<string, string>), ...e2eEnv() };

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.spec.ts",
  workers: 1, // the checks share one database
  fullyParallel: false,
  retries: 0,
  timeout: 180_000, // the test database is ~130 ms per query and photos go through the real worker
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: E2E_BASE_URL,
    ...devices["Pixel 7"], // phone first, like the shoppers
    // Edge ships with Windows; elsewhere use the bundled Chromium.
    ...(process.platform === "win32" ? { channel: "msedge" } : {}),
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      name: "web",
      command: `pnpm exec next start -p ${E2E_PORT}`,
      url: `${E2E_BASE_URL}/api/v1/health`,
      env,
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      name: "worker",
      command: "pnpm exec tsx worker/index.ts",
      wait: { stdout: /started/ },
      env,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: "pipe",
      stderr: "pipe",
    },
  ],
});
