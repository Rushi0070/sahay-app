/**
 * Supabase Client Configuration
 * =============================
 *
 * Next.js build reads NEXT_PUBLIC_* variables at compile time.
 * We keep VITE_* fallbacks so existing local env files continue to work.
 */

import { createClient } from "@supabase/supabase-js";

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  "";

const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  "";

if (process.env.NODE_ENV === "development" && (!supabaseUrl || !supabaseAnonKey)) {
  console.warn("Missing Supabase environment variables. Check your .env file.");
}

export const supabase = createClient(
  supabaseUrl || "https://placeholder.supabase.co",
  supabaseAnonKey || "placeholder-key",
);

/**
 * Sign in with Google OAuth
 * This will redirect to Google login and return with tokens
 */
export async function signInWithGoogle() {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      scopes: "email https://www.googleapis.com/auth/gmail.readonly",
      redirectTo: window.location.origin,
    },
  });

  if (error) throw error;
  return data;
}

/**
 * Sign out the current user
 */
export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

/**
 * Get the current session
 */
export async function getSession() {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  return session;
}

/**
 * Get the Google provider token (for Gmail API)
 */
export async function getProviderToken() {
  const session = await getSession();
  return session?.provider_token || null;
}

/**
 * Subscribe to auth state changes
 */
export function onAuthStateChange(callback) {
  return supabase.auth.onAuthStateChange(callback);
}
