import { createClient } from '@supabase/supabase-js'
import type { Database } from '../data/database.types.ts'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

export const configured = Boolean(url && key)
export const supabase = createClient<Database>(url || 'http://localhost:54321', key || 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'gymlog.auth' },
})
