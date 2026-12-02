import { useState } from 'react'
import { logoUrl, rpc } from '../../lib/supabase'
import { LOGO_ACCEPT, uploadLogo } from '../../lib/logo'
import { onColor } from '../../lib/brand'
import { useAction } from '../../lib/useAction'
import type { Establishment } from '../../lib/types'
import { Button } from '../../ui/components'

const PRESETS = ['#c2410c', '#9a3412', '#b91c1c', '#be123c', '#a16207', '#15803d', '#0f766e', '#1d4ed8', '#6d28d9', '#334155', '#111827']

export function StepBrand({
  est,
  onDone,
  onSkip,
}: {
  est: Establishment
  onDone: (name: string, color: string) => Promise<void>
  onSkip: () => void
}) {
  const { run, pending } = useAction()
  const [name, setName] = useState(est.name)
  const [color, setColor] = useState(est.primary_color)
  const [logoPath, setLogoPath] = useState<string | null>(est.logo_path)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const validColor = /^#[0-9a-fA-F]{6}$/.test(color)
  const logo = logoUrl(logoPath)

  async function upload(file: File) {
    setError(null)
    setUploading(true)
    try {
      setLogoPath(await uploadLogo(est.id, file))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setUploading(false)
    }
  }

  async function save() {
    const r = await run(() => rpc('update_brand', { p_name: name.trim(), p_primary_color: color, p_logo_path: logoPath }))
    if (r.ok) await onDone(name.trim(), color)
  }

  return (
    <div className="stack">
      <div>
        <h1>Sua marca</h1>
        <p className="muted">O logo e a cor aparecem para você e sua equipe no sistema e na tela de login.</p>
      </div>

      <div className="brand-step">
        <div className="stack">
          <div className="field">
            <span className="field-label">Logo</span>
            <label className="logo-drop">
              {logo ? <img src={logo} alt="Logo atual" /> : <span className="muted small">Toque para enviar o logo</span>}
              <input
                type="file"
                accept={LOGO_ACCEPT}
                className="visually-hidden"
                onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
              />
            </label>
            <span className="muted small">{uploading ? 'Enviando…' : 'PNG, JPG, WEBP ou SVG, até 1 MB. Fundo transparente fica melhor.'}</span>
            {error && <p className="form-error">{error}</p>}
            {logoPath && !uploading && (
              <Button variant="ghost" className="btn-sm" onClick={() => setLogoPath(null)}>
                Remover logo
              </Button>
            )}
          </div>

          <label className="field">
            <span className="field-label">Nome exibido</span>
            <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </label>

          <div className="field">
            <span className="field-label">Cor principal</span>
            <div className="swatches">
              {PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="swatch"
                  style={{ background: c }}
                  aria-label={`Cor ${c}`}
                  aria-pressed={color.toLowerCase() === c}
                  onClick={() => setColor(c)}
                />
              ))}
              <label className="swatch swatch-custom" title="Outra cor">
                <input type="color" value={validColor ? color : '#000000'} onChange={(e) => setColor(e.target.value)} aria-label="Escolher outra cor" />
              </label>
            </div>
          </div>
        </div>

        <div className="brand-preview" aria-hidden="true">
          <div className="muted small" style={{ marginBottom: 8 }}>
            Prévia
          </div>
          <div className="preview-phone">
            <div className="preview-head" style={{ background: validColor ? color : undefined, color: validColor ? onColor(color) : undefined }}>
              {logo ? <img src={logo} alt="" /> : <span className="preview-mark">{name.charAt(0) || 'F'}</span>}
              <span className="bold ellipsis">{name || 'Seu estabelecimento'}</span>
            </div>
            <div className="preview-body">
              <div className="preview-card" />
              <div className="preview-card" />
              <div className="preview-btn" style={{ background: validColor ? color : undefined }} />
            </div>
          </div>
        </div>
      </div>

      <div className="onb-actions">
        <Button variant="ghost" onClick={onSkip}>
          Pular
        </Button>
        <Button onClick={save} loading={pending} disabled={uploading || !name.trim() || !validColor}>
          Salvar e continuar
        </Button>
      </div>
    </div>
  )
}
