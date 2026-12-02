import { useState } from 'react'
import { useAuthed } from '../lib/session'
import { logoUrl, rpc } from '../lib/supabase'
import { LOGO_ACCEPT, uploadLogo } from '../lib/logo'
import { useAction } from '../lib/useAction'
import { applyBrand, onColor } from '../lib/brand'
import { Button, PageHeader } from '../ui/components'

export function BrandPage() {
  const { establishment, reload } = useAuthed()
  const { run, pending } = useAction()
  const [name, setName] = useState(establishment.name)
  const [color, setColor] = useState(establishment.primary_color)
  const [logoPath, setLogoPath] = useState<string | null>(establishment.logo_path)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function upload(file: File) {
    setError(null)
    setUploading(true)
    try {
      setLogoPath(await uploadLogo(establishment.id, file))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setUploading(false)
    }
  }

  async function save() {
    const r = await run(() => rpc('update_brand', { p_name: name.trim(), p_primary_color: color, p_logo_path: logoPath }), {
      success: 'Marca atualizada',
    })
    if (r.ok) {
      applyBrand(name.trim(), color)
      await reload()
    }
  }

  const logo = logoUrl(logoPath)
  const loginLink = `${location.origin}/?loja=${establishment.slug}`

  return (
    <>
      <PageHeader title="Marca" back="/mais" />
      <div className="page">
        <label className="field">
          <span className="field-label">Nome do estabelecimento</span>
          <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Cor principal</span>
          <div className="row">
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ width: 64, padding: 4 }} />
            <input className="grow" value={color} maxLength={7} onChange={(e) => setColor(e.target.value)} />
          </div>
        </label>
        <div className="card row" style={{ background: /^#[0-9a-fA-F]{6}$/.test(color) ? color : undefined, color: /^#[0-9a-fA-F]{6}$/.test(color) ? onColor(color) : undefined }}>
          {logo && <img src={logo} alt="" className="head-logo" />}
          <span className="bold">{name || 'Prévia'}</span>
        </div>
        <div className="field">
          <span className="field-label">Logo (PNG, JPG, WEBP ou SVG, até 1 MB)</span>
          <input type="file" accept={LOGO_ACCEPT} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          {uploading && <span className="muted small">Enviando…</span>}
          {logoPath && (
            <Button variant="ghost" className="btn-sm" onClick={() => setLogoPath(null)}>
              Remover logo
            </Button>
          )}
          {error && <p className="form-error">{error}</p>}
        </div>
        <Button block onClick={save} loading={pending} disabled={uploading || !name.trim() || !/^#[0-9a-fA-F]{6}$/.test(color)}>
          Salvar
        </Button>
        <TabCountCard current={establishment.tab_count ?? 50} onSaved={reload} />
        <div className="card stack-sm">
          <span className="field-label">Link de login da equipe</span>
          <code style={{ wordBreak: 'break-all' }}>{loginLink}</code>
          <Button variant="secondary" className="btn-sm" onClick={() => navigator.clipboard?.writeText(loginLink)}>
            Copiar link
          </Button>
        </div>
      </div>
    </>
  )
}

function TabCountCard({ current, onSaved }: { current: number; onSaved: () => Promise<void> }) {
  const { run, pending } = useAction()
  const [value, setValue] = useState(String(current))
  const n = parseInt(value, 10)
  const valid = Number.isInteger(n) && n >= 1 && n <= 500
  async function save() {
    const r = await run(() => rpc('set_tab_count', { p_count: n }), { success: `Agora são ${n} comandas` })
    if (r.ok) await onSaved()
  }
  return (
    <div className="card stack-sm">
      <span className="field-label">Quantidade de comandas numeradas</span>
      <div className="row">
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={500}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          style={{ width: 110, minHeight: 46, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line-strong)', fontSize: 16 }}
          aria-label="Quantidade de comandas"
        />
        <Button variant="secondary" onClick={save} loading={pending} disabled={!valid || n === current}>
          Salvar
        </Button>
      </div>
      <span className="muted small">A tela Comandas mostra de 01 até este número (amarelo = ocupada, verde = livre).</span>
    </div>
  )
}
