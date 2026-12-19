import { config } from "dotenv";

config({ path: ".env.test.local", quiet: true });
config({ path: ".env.local", quiet: true });

if (!process.env.TEST_DATABASE_URL) {
  throw new Error(
    "TEST_DATABASE_URL is not set. Point it at a DEDICATED test database (it is wiped on every run), " +
      "e.g. a local Postgres: postgres://postgres:<password>@localhost:5432/fashionista_test",
  );
}
const sameAsApp =
  process.env.TEST_DATABASE_URL === process.env.DATABASE_URL || process.env.TEST_DATABASE_URL === process.env.DATABASE_URL_DIRECT;
// Escape hatch for a brand-new, still-EMPTY dev project only (e.g. before the first seed).
if (sameAsApp && process.env.ALLOW_TESTS_ON_EMPTY_APP_DB !== "1") {
  throw new Error("TEST_DATABASE_URL must not be the app database — tests truncate every table.");
}
