// Give the already-seeded demo accounts their email + password sign-in,
// without wiping any data. Safe to run more than once.
//   pnpm db:seed-logins
import { createClient } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import { scriptCtx, need } from "@/server/script-context";
import { accounts } from "@/server/db/schema";
import { loadSeedUsers, upsertSeedUser } from "./seed/users";
import { MAKERS, MODERATOR_EMAIL, MODERATOR_PHONE_N, seedEmail, seedPhone } from "./seed/data";

async function main() {
  const { ctx, close } = scriptCtx({ direct: true, max: 2 });
  const admin = createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SECRET_KEY"), { auth: { persistSession: false } });
  try {
    const users = await loadSeedUsers(admin);
    const people = [
      { phone: seedPhone(MODERATOR_PHONE_N), email: MODERATOR_EMAIL },
      ...MAKERS.map((m) => ({ phone: seedPhone(m.n), email: seedEmail(m.handle) })),
    ];
    let done = 0;
    for (const p of people) {
      if (!users.byPhone.has(p.phone) && !users.byEmail.has(p.email)) continue; // not seeded here
      const id = await upsertSeedUser(admin, users, p.phone, p.email);
      await ctx.db.update(accounts).set({ email: p.email }).where(eq(accounts.authUserId, id));
      done++;
    }
    console.log(`[seed-logins] ${done} demo accounts can sign in with email + password`);
  } finally {
    await close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
