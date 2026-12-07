// One shared database connection for all server functions.
// Uses the secret key, which bypasses Row Level Security — so this file must
// only ever run on the server (it lives under /api, never imported by /src).

import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SECRET_KEY

if (!url || !key) {
  throw new Error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY environment variable')
}

export const db = createClient(url, key, {
  auth: { persistSession: false },
})

/** Turns "hours ago" into a timestamp. */
export function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()
}
