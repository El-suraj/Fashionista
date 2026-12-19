import type { SupabaseClient } from "@supabase/supabase-js";
import { seedPassword } from "./data";

/** Only the auth admin API is used, so any typed client will do. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
type SeedUsers = { byPhone: Map<string, string>; byEmail: Map<string, string> };

export async function loadSeedUsers(admin: Admin): Promise<SeedUsers> {
  const out: SeedUsers = { byPhone: new Map(), byEmail: new Map() };
  for (let page = 1; page < 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    for (const u of data.users) {
      if (u.phone) out.byPhone.set(`+${u.phone.replace(/^\+/, "")}`, u.id);
      if (u.email) out.byEmail.set(u.email.toLowerCase(), u.id);
    }
    if (data.users.length < 200) break;
  }
  return out;
}

/** Creates the demo user, or gives an existing one its demo email + password. */
export async function upsertSeedUser(admin: Admin, users: SeedUsers, phone: string, email: string): Promise<string> {
  const attrs = { email, password: seedPassword(), email_confirm: true, phone, phone_confirm: true };
  const known = users.byPhone.get(phone) ?? users.byEmail.get(email);
  if (known) {
    const { error } = await admin.auth.admin.updateUserById(known, attrs);
    if (error) throw new Error(`updateUser ${email}: ${error.message}`);
    return known;
  }
  const { data, error } = await admin.auth.admin.createUser(attrs);
  if (error || !data.user) throw new Error(`createUser ${email}: ${error?.message}`);
  users.byPhone.set(phone, data.user.id);
  users.byEmail.set(email, data.user.id);
  return data.user.id;
}
