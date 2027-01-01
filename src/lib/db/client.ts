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

/**
 * Which sign-in providers the project actually has switched on.
 *
 * supabase-js does NOT report an unconfigured provider as an error.
 * `signInWithOAuth` sets window.location and returns cleanly, and the
 * patient lands on Supabase's own endpoint looking at
 *   {"code":400,"error_code":"validation_failed","msg":"Unsupported
 *    provider: provider is not enabled"}
 * -- out of the app, on a page with no way back. Guarding after the
 * call was never going to work, so this asks first. The answer is
 * public (it is what the sign-in page of any Supabase project is
 * allowed to know) and small, and it is fetched on the click rather
 * than on every page load.
 */
export async function enabledProviders(): Promise<Set<string>> {
  if (!url || !key) return new Set();
  try {
    const r = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
    if (!r.ok) return new Set();
    const body = (await r.json()) as { external?: Record<string, boolean> };
    return new Set(
      Object.entries(body.external ?? {})
        .filter(([, on]) => on)
        .map(([name]) => name)
    );
  } catch {
    // Offline, or the project is unreachable. Saying "not switched on"
    // here would be a guess; the caller treats an empty set as unknown
    // and lets the redirect happen, which fails visibly rather than
    // silently blaming the clinic's configuration.
    return new Set();
  }
}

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
