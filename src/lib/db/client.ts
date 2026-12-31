/**
 * The browser's connection to the database.
 *
 * The key here is the publishable one. It identifies the project and grants
 * nothing: db/003_supabase_defaults.sql revokes every privilege from `anon`,
 * so this key on its own reads no row in any table. What a signed-in person
 * can see is decided by the policies in db/002_auth_and_policies.sql, which
 * read the staff row behind their login.
 *
 * The service role key is not here and must never be. It bypasses every one
 * of those policies, so it does not belong in anything the browser loads.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * True when the project has somewhere to connect to. The demo still runs
 * without it, on the fixture, so a missing .env.local is a mode rather than
 * a crash — but it is reported rather than hidden, because a clinic looking
 * at its own patient list has to know whether it is looking at real data.
 */
export const dbConfigured = Boolean(url && key);

let client: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (!dbConfigured) {
    throw new Error(
      "No database configured. Copy .env.example to .env.local and fill in " +
        "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }
  // One client for the tab: it holds the signed-in session and refreshes the
  // token. A second one would race the first over the same stored session.
  client ??= createClient(url!, key!, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  return client;
}
