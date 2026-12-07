import { createClient, type SupabaseClient } from '@supabase/supabase-js'

function getSupabaseEnv(): { url: string; anonKey: string } | null {
  const rawUrl = import.meta.env.VITE_SUPABASE_URL
  const rawAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
  const url = typeof rawUrl === 'string' ? rawUrl.trim() : ''
  const anonKey = typeof rawAnonKey === 'string' ? rawAnonKey.trim() : ''
  if (!url || !anonKey) return null
  return { url, anonKey }
}

let cachedClient: SupabaseClient | null = null

/** Returns true when both public Supabase env variables are configured. */
export function isCloudMode(): boolean {
  return getSupabaseEnv() !== null
}

/** Lazily initializes and returns the singleton Supabase browser client, or null in local mode. */
export function getSupabaseClient(): SupabaseClient | null {
  const env = getSupabaseEnv()
  if (!env) return null
  if (!cachedClient) {
    cachedClient = createClient(env.url, env.anonKey)
  }
  return cachedClient
}
