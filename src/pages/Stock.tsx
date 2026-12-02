import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useProducts, usePeopleNames } from '../lib/queries'
import { supabase, rpc } from '../lib/supabase'
import { useAction } from '../lib/useAction'
import type { Product, StockMovement } from '../lib/types'
import { Button, Chip, Empty, Loading, PageHeader, Sheet, Stepper, fmtDateTime } from '../ui/components'

const KIND_LABEL: Record<StockMovement['kind'], string> = { sale: 'Venda', cancel: 'Cancelamento', in: 'Entrada', out: 'Saída' }

export function StockPage() {
  const products = useProducts()
  const names = usePeopleNames()
  const [adjust, setAdjust] = useState<{ p: Product; kind: 'in' | 'out' } | null>(null)
  const [onlyLow, setOnlyLow] = useState(false)
  const movements = useQuery({
    queryKey: ['stock_movements'],
    queryFn: async () => {
      const { data, error } = await supabase.from('stock_movements').select('*').order('created_at', { ascending: false }).limit(40)
      if (error) throw error
      return data as StockMovement[]
    },
  })

  const tracked = (products.data ?? []).filter((p) => p.track_stock)
  const low = tracked.filter((p) => p.stock_qty <= p.stock_min)
  const shown = onlyLow ? low : tracked
  const pname = (id: string) => products.data?.find((p) => p.id === id)?.name ?? '—'

  return (
    <>
      <PageHeader title="Estoque" back="/mais" sub={low.length ? `${low.length} abaixo do mínimo` : 'Tudo acima do mínimo'} />
      <div className="page">
        <div className="chips">
          <Chip active={!onlyLow} onClick={() => setOnlyLow(false)}>
            Todos ({tracked.length})
          </Chip>
          <Chip active={onlyLow} onClick={() => setOnlyLow(true)}>
            Abaixo do mínimo ({low.length})
          </Chip>
        </div>
        {products.isLoading ? (
          <Loading />
        ) : shown.length === 0 ? (
          <Empty>{tracked.length === 0 ? 'Nenhum produto com controle de estoque. Ative em Cardápio.' : 'Nada abaixo do mínimo.'}</Empty>
        ) : (
          <div className="list">
            {shown.map((p) => {
              const isLow = p.stock_qty <= p.stock_min
              return (
                <div key={p.id} className="list-item">
                  <span className="grow">
                    <span className="bold">{p.name}</span>
                    <br />
                    <span className="muted small">Mínimo {p.stock_min}</span>
                  </span>
                  <span className={`badge ${p.stock_qty <= 0 ? 'badge-danger' : isLow ? 'badge-warn' : ''}`} style={{ fontSize: '0.95rem' }}>
                    {p.stock_qty}
                  </span>
                  <Button variant="secondary" className="btn-sm" onClick={() => setAdjust({ p, kind: 'in' })}>
                    +
                  </Button>
                  <Button variant="secondary" className="btn-sm" onClick={() => setAdjust({ p, kind: 'out' })}>
                    −
                  </Button>
                </div>
              )
            })}
          </div>
        )}
        <p className="muted small">A venda não é bloqueada com estoque zerado; o estoque pode ficar negativo até a próxima entrada.</p>

        <div className="section-title">Últimos movimentos</div>
        <div className="list">
          {(movements.data ?? []).map((m) => (
            <div key={m.id} className="list-item">
              <span className="grow">
                <span className="bold">{pname(m.product_id)}</span>
                <br />
                <span className="muted small">
                  {KIND_LABEL[m.kind]} · {fmtDateTime(m.created_at)}
                  {m.created_by && ` · ${names.get(m.created_by) ?? ''}`}
                  {m.reason && ` · ${m.reason}`}
                </span>
              </span>
              <span className={`bold ${m.delta < 0 ? 'neg money' : 'money'}`}>{m.delta > 0 ? `+${m.delta}` : m.delta}</span>
            </div>
          ))}
          {movements.data?.length === 0 && <div className="list-item muted">Sem movimentos.</div>}
        </div>
      </div>
      <AdjustSheet target={adjust} onClose={() => setAdjust(null)} />
    </>
  )
}

function AdjustSheet({ target, onClose }: { target: { p: Product; kind: 'in' | 'out' } | null; onClose: () => void }) {
  const { run, pending } = useAction()
  const [qty, setQty] = useState(1)
  const [reason, setReason] = useState('')
  const isOut = target?.kind === 'out'
  async function submit() {
    const r = await run(
      () => rpc('stock_adjust', { p_product_id: target!.p.id, p_kind: target!.kind, p_quantity: qty, p_reason: reason.trim() || null }),
      { success: isOut ? 'Saída registrada' : 'Entrada registrada' },
    )
    if (r.ok) {
      setQty(1)
      setReason('')
      onClose()
    }
  }
  return (
    <Sheet
      open={!!target}
      onClose={onClose}
      title={target ? `${isOut ? 'Saída' : 'Entrada'} · ${target.p.name}` : ''}
      footer={
        <Button block onClick={submit} loading={pending} disabled={isOut && reason.trim().length < 3}>
          Registrar {isOut ? 'saída' : 'entrada'} de {qty}
        </Button>
      }
    >
      <div className="row-between">
        <span>Quantidade</span>
        <Stepper value={qty} onChange={setQty} max={9999} />
      </div>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        value={qty}
        onChange={(e) => setQty(Math.max(1, parseInt(e.target.value || '1', 10)))}
        style={{ minHeight: 48, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)', fontSize: 16 }}
        aria-label="Quantidade"
      />
      <label className="field">
        <span className="field-label">Motivo {isOut ? '(obrigatório: perda, consumo interno…)' : '(opcional: compra, fornecedor…)'}</span>
        <input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
      </label>
      {target && (
        <p className="muted small">
          Estoque atual {target.p.stock_qty} → {target.p.stock_qty + (isOut ? -qty : qty)}
        </p>
      )}
    </Sheet>
  )
}
