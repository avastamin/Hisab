import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/**
 * The signed-in user for a Server Action, or a redirect to /login. Uses getClaims(), which checks the session's
 * JWT against the project's published signing keys locally (cached after the first fetch) instead of asking the
 * Supabase Auth server on every save the way getUser() does. RLS still guards every query with the same token.
 */
export async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) redirect("/login");
  return { supabase, user: { id } };
}
