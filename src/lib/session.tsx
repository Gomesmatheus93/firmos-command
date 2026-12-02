import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { Establishment, Profile } from './types'
import { applyBrand, DEFAULT_BRAND } from './brand'

interface SessionState {
  loading: boolean
  session: Session | null
  profile: Profile | null
  establishment: Establishment | null
  error: string | null
  /** Conta nova, sem estabelecimento: precisa passar pelo onboarding. */
  needsEstablishment: boolean
  isAdmin: boolean
  canCash: boolean
  reload: () => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<SessionState | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [establishment, setEstablishment] = useState<Establishment | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [needsEstablishment, setNeedsEstablishment] = useState(false)

  async function loadProfile(s: Session | null) {
    setError(null)
    setNeedsEstablishment(false)
    if (!s) {
      setProfile(null)
      setEstablishment(null)
      setLoading(false)
      return
    }
    const { data: p, error: pe } = await supabase
      .from('profiles')
      .select('*')
      .eq('user_id', s.user.id)
      .maybeSingle<Profile>()
    if (pe) {
      setError('Não foi possível carregar seu perfil. Verifique a internet.')
      setLoading(false)
      return
    }
    if (!p) {
      setProfile(null)
      setEstablishment(null)
      setNeedsEstablishment(true)
      setLoading(false)
      return
    }
    if (p.active && p.expires_at && new Date(p.expires_at) <= new Date()) {
      setProfile(null)
      setEstablishment(null)
      setError('Seu acesso provisório expirou. Peça um novo ao administrador.')
      setLoading(false)
      return
    }
    if (!p.active) {
      setProfile(null)
      setEstablishment(null)
      setError('Seu usuário não está ativo em nenhum estabelecimento. Fale com o administrador.')
      setLoading(false)
      return
    }
    const { data: e } = await supabase.from('establishments').select('*').eq('id', p.establishment_id).maybeSingle<Establishment>()
    setProfile(p)
    setEstablishment(e ?? null)
    if (e) {
      applyBrand(e.name, e.primary_color)
    }
    setLoading(false)
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      loadProfile(data.session)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        setLoading(true)
        loadProfile(s)
      }
    })
    return () => sub.subscription.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const value: SessionState = {
    loading,
    session,
    profile,
    establishment,
    error,
    needsEstablishment,
    isAdmin: profile?.role === 'admin',
    canCash: profile?.role === 'admin' || !!profile?.can_manage_cash,
    reload: () => loadProfile(session),
    signOut: async () => {
      const slug = establishment?.slug
      await supabase.auth.signOut()
      qc.clear()
      applyBrand(DEFAULT_BRAND.name, DEFAULT_BRAND.color)
      window.location.replace(slug ? `/?loja=${encodeURIComponent(slug)}` : '/')
    },
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSession() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSession fora do SessionProvider')
  return v
}

/** Para telas internas: perfil e estabelecimento garantidamente presentes. */
export function useAuthed() {
  const s = useSession()
  if (!s.profile || !s.establishment) throw new Error('Não autenticado')
  return { ...s, profile: s.profile, establishment: s.establishment }
}
