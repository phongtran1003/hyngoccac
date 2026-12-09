import type { SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

const clients = new Map<boolean, Promise<SupabaseClient>>()

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseAnonKey)
}

export async function getSupabaseClient(rememberMe = true): Promise<SupabaseClient> {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment.',
    )
  }

  const cachedClient = clients.get(rememberMe)
  if (cachedClient) return cachedClient

  const projectRef = new URL(supabaseUrl).hostname.split('.')[0]
  const clientPromise = import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storageKey: `sb-${projectRef}-auth-token${rememberMe ? '' : '-tab'}`,
        storage: rememberMe ? window.localStorage : window.sessionStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    }),
  )
  clients.set(rememberMe, clientPromise)
  return clientPromise
}
