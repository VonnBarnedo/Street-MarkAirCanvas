/**
 * supabaseConfig.js
 * Central configuration for Street-Mark AirCanvas backend integration.
 *
 * SECURITY NOTICE (Section 5.3):
 *  - Only place the public Supabase Project URL and Publishable / Anon Key here.
 *  - NEVER put your Supabase service_role key in browser-side JavaScript.
 *  - Access control is enforced on Supabase using Row Level Security (RLS) and
 *    Storage policies defined in supabase/schema.sql.
 *
 * Leave SUPABASE_URL and SUPABASE_ANON_KEY empty to run in clearly labelled
 * Demo Mode (browser localStorage + sample Pasay City records).
 */

export const SUPABASE_CONFIG = Object.freeze({
  SUPABASE_URL: 'https://vpedckqawsywtzgeakly.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_nT9vVp3pCT4RMOuWk38_VA_8XakT1fy',
  STORAGE_BUCKET: 'inspection-images',
  INSPECTIONS_TABLE: 'inspections',
  ADMIN_TABLE: 'admin_users',
});

// Clearly labelled Demo Mode credentials used ONLY when Supabase is not configured yet
export const DEMO_ADMIN_CREDENTIALS = Object.freeze({
  email: 'admin@streetmark.demo',
  password: 'admin123',
  fullName: 'Demo Administrator',
});

export function isSupabaseConfigured() {
  const url = (SUPABASE_CONFIG.SUPABASE_URL || '').trim();
  const key = (SUPABASE_CONFIG.SUPABASE_ANON_KEY || '').trim();
  return (
    url.startsWith('https://') &&
    url.includes('.supabase.co') &&
    key.length > 20 &&
    !url.includes('YOUR-PROJECT') &&
    !key.includes('YOUR-ANON')
  );
}
