import { useEffect, useState } from 'react'
import { useSession } from '../../lib/session'
import { rpc } from '../../lib/supabase'
import { useAction } from '../../lib/useAction'
import { BUSINESS_TYPES, slugify } from '../../lib/businessTypes'
import { Button } from '../../ui/components'

export function StepBusiness({ onDone }: { onDone: () => Promise<void> }) {
  const { session } = useSession()
  const { run, pending } = useAction()
  const [type, setType] = useState<string>('')
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)
  const [owner, setOwner] = useState<string>((session?.user.user_metadata?.name as string | undefined) ?? '')
  const [available, setAvailable] = useState<boolean | null>(null)

  useEffect(() => {
    if (!slugEdited) setSlug(slugify(name))
  }, [name, slugEdited])

  // Verifica se o endereço está livre (com atraso, para não consultar a cada tecla)
  useEffect(() => {
    setAvailable(null)
    if (slug.length < 3) return
    const t = setTimeout(async () => {
      try {
        setAvailable(await rpc<boolean>('slug_available', { p_slug: slug }))
      } catch {
        setAvailable(null)
      }
    }, 400)
    return () => clearTimeout(t)
  }, [slug])

  const chosen = BUSINESS_TYPES.find((b) => b.id === type)
  const valid = !!type && name.trim() && owner.trim() && /^[a-z0-9][a-z0-9-]{2,39}$/.test(slug) && available !== false

  async function submit() {
    const r = await run(
      () =>
        rpc('create_my_establishment', {
          p_name: name.trim(),
          p_slug: slug,
          p_business_type: type,
          p_admin_name: owner.trim(),
          p_primary_color: chosen?.color ?? '#c2410c',
        }),
      { success: 'Estabelecimento criado!' },
    )
    if (r.ok) await onDone()
  }

  return (
    <div className="stack">
      <div>
        <h1>Vamos configurar seu estabelecimento</h1>
        <p className="muted">Leva uns 2 minutos. Dá para mudar tudo depois.</p>
      </div>

      <div className="stack-sm">
        <span className="field-label">Qual é o tipo do seu comércio?</span>
        <div className="type-grid" role="radiogroup" aria-label="Tipo de comércio">
          {BUSINESS_TYPES.map((b) => (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={type === b.id}
              className="type-card"
              style={{ ['--type-color' as string]: b.color }}
              onClick={() => setType(b.id)}
            >
              <span className="type-dot" />
              <span className="bold">{b.label}</span>
              <span className="muted small">{b.hint}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="form-grid">
        <label className="field">
          <span className="field-label">Nome do estabelecimento</span>
          <input value={name} maxLength={80} placeholder="Ex.: Churrasco Nobre" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Seu nome</span>
          <input value={owner} maxLength={80} placeholder="Como a equipe vai te ver" onChange={(e) => setOwner(e.target.value)} />
        </label>
      </div>

      <label className="field">
        <span className="field-label">Endereço da sua loja (link de acesso da equipe)</span>
        <div className="slug-input">
          <span className="muted">{location.host}/?loja=</span>
          <input
            value={slug}
            maxLength={40}
            onChange={(e) => {
              setSlugEdited(true)
              setSlug(slugify(e.target.value) || e.target.value.toLowerCase())
            }}
          />
        </div>
        <span className={`small ${available === false ? 'form-error' : 'muted'}`}>
          {slug.length < 3
            ? 'Mínimo de 3 caracteres: letras, números e hífen.'
            : available === null
              ? 'Verificando…'
              : available
                ? '✓ Disponível'
                : 'Este endereço já está em uso.'}
        </span>
      </label>

      <div className="onb-actions">
        <span />
        <Button onClick={submit} loading={pending} disabled={!valid}>
          Criar e continuar
        </Button>
      </div>
    </div>
  )
}
