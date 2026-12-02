import { useMemo, useState } from 'react'
import { useProducts } from '../../lib/queries'
import { rpc } from '../../lib/supabase'
import { useAction } from '../../lib/useAction'
import { businessType } from '../../lib/businessTypes'
import { parseMenu, type ImportItem } from '../../lib/menuImport'
import { brl, centsToInput, digitsToCents } from '../../lib/money'
import type { Establishment } from '../../lib/types'
import { Button } from '../../ui/components'

type Mode = 'template' | 'import'

const EXAMPLE = `Carnes
Picanha - 89,90
Fraldinha - 69,90

Bebidas
Cerveja 600ml - 14,00
Refrigerante lata - 6,00`

export function StepMenu({ est, onDone, onBack }: { est: Establishment; onDone: () => Promise<void>; onBack: () => void }) {
  const products = useProducts()
  const { run, pending } = useAction()
  const type = businessType(est.business_type)
  const hasTemplate = (type?.products.length ?? 0) > 0
  const [mode, setMode] = useState<Mode>(hasTemplate ? 'template' : 'import')

  // Sugestão: começa com todos marcados, preço editável
  const [tpl, setTpl] = useState(() =>
    (type?.products ?? []).map((p) => ({ ...p, on: true, track_stock: !!p.track_stock, stock_qty: 0 })),
  )

  // Importação
  const [text, setText] = useState('')
  const parsed = useMemo(() => parseMenu(text), [text])
  const [removed, setRemoved] = useState<Set<number>>(new Set())

  const existing = products.data?.length ?? 0
  const items: ImportItem[] =
    mode === 'template'
      ? tpl.filter((p) => p.on).map(({ name, category, price_cents, track_stock }) => ({ name, category, price_cents, track_stock, stock_qty: 0 }))
      : parsed.items.filter((_, i) => !removed.has(i))

  async function readFile(file: File) {
    if (file.size > 512 * 1024) return alert('Arquivo muito grande (máx. 512 KB).')
    const buf = await file.arrayBuffer()
    // Tenta UTF-8; se vier com caracteres quebrados (Excel antigo), usa Windows-1252
    let t = new TextDecoder('utf-8').decode(buf)
    if (t.includes('�')) t = new TextDecoder('windows-1252').decode(buf)
    setRemoved(new Set())
    setText(t)
  }

  async function save() {
    const r = await run(() => rpc<number>('import_products', { p_items: items }), {
      success: `${items.length} produto${items.length === 1 ? '' : 's'} adicionado${items.length === 1 ? '' : 's'}`,
    })
    if (r.ok) await onDone()
  }

  return (
    <div className="stack">
      <div>
        <h1>Seu cardápio</h1>
        <p className="muted">
          {existing > 0
            ? `Você já tem ${existing} produto${existing === 1 ? '' : 's'}. Pode adicionar mais ou seguir.`
            : 'Comece com uma sugestão pronta ou cole a lista que você já tem. Ajustes finos ficam na tela Cardápio.'}
        </p>
      </div>

      <div className="segmented" role="group">
        {hasTemplate && (
          <button aria-pressed={mode === 'template'} onClick={() => setMode('template')}>
            Sugestão para {type!.label}
          </button>
        )}
        <button aria-pressed={mode === 'import'} onClick={() => setMode('import')}>
          Colar lista / planilha
        </button>
      </div>

      {mode === 'template' ? (
        <div className="list">
          {tpl.map((p, i) => (
            <div key={p.name} className="list-item tpl-row">
              <input
                type="checkbox"
                checked={p.on}
                aria-label={`Incluir ${p.name}`}
                onChange={(e) => setTpl(tpl.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))}
              />
              <span className={`grow ${p.on ? '' : 'muted'}`}>
                <span className="bold">{p.name}</span>
                <br />
                <span className="muted small">
                  {p.category}
                  {p.track_stock && ' · controla estoque'}
                </span>
              </span>
              <span className="price-input">
                <span>R$</span>
                <input
                  inputMode="numeric"
                  value={centsToInput(p.price_cents)}
                  aria-label={`Preço de ${p.name}`}
                  disabled={!p.on}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setTpl(tpl.map((x, j) => (j === i ? { ...x, price_cents: digitsToCents(e.target.value) } : x)))}
                />
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="stack">
          <div className="import-help small muted">
            Cole do Excel/Google Planilhas (colunas <b>Nome · Categoria · Preço · Estoque</b>) ou digite uma lista como no exemplo.
            Linhas sem preço viram título de categoria.
          </div>
          <textarea
            className="import-area"
            value={text}
            placeholder={EXAMPLE}
            rows={8}
            onChange={(e) => {
              setRemoved(new Set())
              setText(e.target.value)
            }}
          />
          <label className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}>
            Importar arquivo CSV
            <input
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              className="visually-hidden"
              onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])}
            />
          </label>

          {parsed.errors.length > 0 && (
            <div className="banner banner-warn">
              {parsed.errors.length} linha{parsed.errors.length > 1 ? 's' : ''} ignorada{parsed.errors.length > 1 ? 's' : ''}:
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {parsed.errors.slice(0, 5).map((e) => (
                  <li key={e.line}>
                    Linha {e.line}: {e.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {parsed.items.length > 0 && (
            <div className="list">
              {parsed.items.map((p, i) =>
                removed.has(i) ? null : (
                  <div key={i} className="list-item">
                    <span className="grow">
                      <span className="bold">{p.name}</span>
                      <br />
                      <span className="muted small">
                        {p.category}
                        {p.track_stock && ` · estoque ${p.stock_qty}`}
                      </span>
                    </span>
                    <span className="money bold">{brl(p.price_cents)}</span>
                    <button className="icon-btn" aria-label={`Remover ${p.name}`} onClick={() => setRemoved(new Set(removed).add(i))}>
                      ✕
                    </button>
                  </div>
                ),
              )}
            </div>
          )}
        </div>
      )}

      <div className="onb-actions">
        <Button variant="ghost" onClick={onBack}>
          Voltar
        </Button>
        <div className="row">
          <Button variant="secondary" onClick={() => onDone()}>
            {existing > 0 ? 'Seguir' : 'Pular por agora'}
          </Button>
          <Button onClick={save} loading={pending} disabled={items.length === 0}>
            Adicionar {items.length} produto{items.length === 1 ? '' : 's'}
          </Button>
        </div>
      </div>
    </div>
  )
}
