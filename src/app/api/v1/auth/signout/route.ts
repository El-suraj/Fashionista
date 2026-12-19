import { route } from "@/server/http";
import { supabaseAuth } from "@/server/auth";

export const POST = route(async () => {
  const supabase = await supabaseAuth();
  await supabase.auth.signOut();
  return { signedOut: true };
});
