import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase, logoUrl } from '../lib/supabase'
import { applyBrand, DEFAULT_BRAND } from '../lib/brand'
import { friendlyError } from '../lib/errors'
import { loginIdentifier } from '../lib/provisional'
import { Button } from '../ui/components'

interface Brand {
  name: string
  primary_color: string
  logo_path: string | null
}

export function LoginPage() {
  const [params] = useSearchParams()
  const slug = (params.get('loja') ?? '').trim().toLowerCase()
  const [brand, setBrand] = useState<Brand | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  // Cadastro só no endereço geral: quem entra pelo link da loja (?loja=) é da equipe
  const [mode, setMode] = useState<'login' | 'signup'>(params.get('cadastro') !== null && !slug ? 'signup' : 'login')
  const [fullName, setFullName] = useState('')
  const canSignup = !slug

  useEffect(() => {
    if (!slug) {
      applyBrand(DEFAULT_BRAND.name, DEFAULT_BRAND.color)
      return
    }
    supabase.rpc('public_brand', { p_slug: slug }).then(({ data }) => {
      const b = (data as Brand[] | null)?.[0]
      if (b) {
        setBrand(b)
        applyBrand(b.name, b.primary_color)
      } else {
        applyBrand(DEFAULT_BRAND.name, DEFAULT_BRAND.color)
      }
    })
  }, [slug])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    setInfo(null)
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email: loginIdentifier(email, slug), password })
      if (error) setError(friendlyError(error))
    } else {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { name: fullName.trim() }, emailRedirectTo: location.origin },
      })
      if (error) setError(friendlyError(error))
      else if (data.user && data.user.identities?.length === 0) setError('Este e-mail já tem conta. Use "Entrar".')
      else if (!data.session) {
        setInfo(`Enviamos um link de confirmação para ${email.trim()}. Abra o e-mail, confirme e depois entre aqui.`)
        setMode('login')
      }
      // Com sessão, o app abre direto no onboarding
    }
    setBusy(false)
  }

  function switchMode(m: 'login' | 'signup') {
    setMode(m)
    setError(null)
    setInfo(null)
  }

  const name = brand?.name ?? DEFAULT_BRAND.name
  const logo = logoUrl(brand?.logo_path)

  return (
    <div className="login-shell">
      <aside className="login-hero">
        <div className="login-brand">
          {logo ? <img src={logo} alt="" className="login-logo" /> : <div className="login-mark">{name.charAt(0)}</div>}
          <h1>{name}</h1>
          <p className="login-tag">Comandas, caixa e estoque na palma da mão.</p>
        </div>
        <p className="login-foot desktop-only">Firmus Comand · Firmus Tech</p>
      </aside>
      <main className="login-panel">
        <form onSubmit={submit} className="login-form">
          {canSignup && (
            <div className="segmented" role="group" aria-label="Entrar ou criar conta">
              <button type="button" aria-pressed={mode === 'login'} onClick={() => switchMode('login')}>
                Entrar
              </button>
              <button type="button" aria-pressed={mode === 'signup'} onClick={() => switchMode('signup')}>
                Criar conta
              </button>
            </div>
          )}
          <div>
            <h2>{mode === 'login' ? 'Entrar' : 'Crie sua conta grátis'}</h2>
            <p className="muted small">
              {mode === 'signup'
                ? 'Para donos de estabelecimento. Em seguida você configura sua loja, logo e cardápio.'
                : slug
                  ? 'Use o usuário e a senha que o administrador te passou.'
                  : 'Acesse com seu e-mail e senha.'}
            </p>
          </div>
          {mode === 'signup' && (
            <label className="field">
              <span className="field-label">Seu nome</span>
              <input autoComplete="name" required maxLength={80} value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </label>
          )}
          <label className="field">
            <span className="field-label">{mode === 'login' && slug ? 'Usuário ou e-mail' : 'E-mail'}</span>
            <input
              type={mode === 'login' && slug ? 'text' : 'email'}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete={mode === 'login' ? 'username' : 'email'}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Senha{mode === 'signup' && ' (mínimo 8 caracteres)'}</span>
            <input
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={mode === 'signup' ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {info && (
            <p className="banner banner-ok" role="status">
              {info}
            </p>
          )}
          <Button type="submit" block loading={busy}>
            {mode === 'login' ? 'Entrar' : 'Criar conta'}
          </Button>
          {!canSignup && (
            <p className="muted small center">
              É dono de um estabelecimento?{' '}
              <a href="/?cadastro" style={{ color: 'var(--brand)', fontWeight: 600 }}>
                Criar conta
              </a>
            </p>
          )}
          {brand && <p className="muted small center mobile-only">Firmus Comand</p>}
        </form>
      </main>
    </div>
  )
}
