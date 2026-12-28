import { createClient } from '@supabase/supabase-js'
import type { Database } from '../data/database.types.ts'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** Read before the client starts, because it clears the address once the link has been used. */
export const recoveryLink = typeof location !== 'undefined' && /[#&?]type=recovery/.test(location.hash + location.search)
export const linkError = typeof location === 'undefined' ? null : new URLSearchParams(location.hash.slice(1)).get('error_description')

export const configured = Boolean(url && key)
export const supabase = createClient<Database>(url || 'http://localhost:54321', key || 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'gymlog.auth' },
})
