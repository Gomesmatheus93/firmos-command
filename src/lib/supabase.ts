import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configMissing = !url || !anonKey

// Somente a chave pública (anon). A chave secreta nunca vai para o frontend.
export const supabase = createClient(url || 'http://localhost', anonKey || 'missing', {
  auth: { persistSession: true, autoRefreshToken: true },
})

/**
 * Cliente separado, sem guardar sessão: usado para criar a conta provisória
 * sem deslogar o adm que está usando o app.
 */
export function isolatedClient() {
  return createClient(url || 'http://localhost', anonKey || 'missing', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'firmus-isolated' },
  })
}

export function logoUrl(path: string | null | undefined): string | null {
  if (!path) return null
  return supabase.storage.from('logos').getPublicUrl(path).data.publicUrl
}

/** Chama uma função do banco e lança erro amigável se falhar. */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}
