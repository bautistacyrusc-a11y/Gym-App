import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import type { Database } from '../../src/data/database.types.ts'

if (existsSync('.env.local')) process.loadEnvFile('.env.local')
const url = process.env.VITE_SUPABASE_URL ?? ''
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''
// These tests write and delete accounts, so they refuse to run against anything but a local stack.
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error('Database tests only run against a local Supabase stack.')

export type Client = SupabaseClient<Database>
export interface User {
  id: string
  email: string
  password: string
  client: Client
}
export const anonymous = (fetcher?: typeof fetch): Client =>
  createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: fetcher ? { fetch: fetcher } : {} })

export async function newUser(): Promise<User> {
  const client = anonymous()
  const email = `db-${randomUUID()}@example.com`
  const password = `pw-${randomUUID()}`
  const { data, error } = await client.auth.signUp({ email, password })
  if (error || !data.user) throw error ?? new Error('no user')
  return { id: data.user.id, email, password, client }
}
export async function secondDevice(user: User, fetcher?: typeof fetch): Promise<Client> {
  const client = anonymous(fetcher)
  const { error } = await client.auth.signInWithPassword(user)
  if (error) throw error
  return client
}
