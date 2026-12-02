import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { rpc } from '../lib/supabase'
import { brl } from '../lib/money'
import { METHOD_LABEL, type PayMethod } from '../lib/types'
import { ErrorBox, Loading, PageHeader, fmtTime } from '../ui/components'

interface DaySummary {
  day: string
  from: string
  to: string
  received_cents: number
  by_method: Partial<Record<PayMethod, number>>
  sold_cents: number
  discount_cents: number
  open_tabs: number
  open_tabs_balance_cents: number
  closed_tabs: number
  cancellations: { product_name: string; quantity: number; total_cents: number; reason: string; canceled_at: string; tab_label: string; canceled_by: string | null }[]
  top_products: { product_name: string; quantity: number; total_cents: number }[]
}

export function SummaryPage() {
  const [day, setDay] = useState<string>('') // vazio = dia comercial atual
  const q = useQuery({
    queryKey: ['day_summary', day],
    queryFn: () => rpc<DaySummary>('day_summary', { p_day: day || null }),
  })
  const s = q.data

  return (
    <>
      <PageHeader title="Resumo do dia" back="/mais" sub={s ? new Date(s.day + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }) : ' '} />
      <div className="page">
        <label className="field">
          <span className="field-label">Dia (o dia vira às 6h)</span>
          <input type="date" value={day || s?.day || ''} onChange={(e) => setDay(e.target.value)} />
        </label>
        {q.isLoading ? (
          <Loading />
        ) : q.error ? (
          <ErrorBox error={q.error} onRetry={() => q.refetch()} />
        ) : s ? (
          <>
            <div className="stat-grid">
              <div className="stat">
                <div className="k">Recebido</div>
                <div className="v">{brl(s.received_cents)}</div>
              </div>
              <div className="stat">
                <div className="k">Vendido</div>
                <div className="v">{brl(s.sold_cents)}</div>
              </div>
              <div className="stat">
                <div className="k">Comandas abertas</div>
                <div className="v">{s.open_tabs}</div>
                <div className="k">{brl(s.open_tabs_balance_cents)} a receber</div>
              </div>
              <div className="stat">
                <div className="k">Comandas fechadas</div>
                <div className="v">{s.closed_tabs}</div>
                {s.discount_cents > 0 && <div className="k">Descontos {brl(s.discount_cents)}</div>}
              </div>
            </div>

            <div className="section-title">Por forma de pagamento</div>
            <div className="card kv">
              {(['pix', 'cash', 'card'] as PayMethod[]).map((m) => (
                <Row key={m} k={METHOD_LABEL[m]} v={brl(s.by_method[m] ?? 0)} />
              ))}
            </div>

            <div className="section-title">5 mais vendidos</div>
            <div className="list">
              {s.top_products.map((p, i) => (
                <div key={p.product_name} className="list-item">
                  <span className="bold">{i + 1}.</span>
                  <span className="grow">{p.product_name}</span>
                  <span className="muted">{p.quantity} un.</span>
                  <span className="money">{brl(p.total_cents)}</span>
                </div>
              ))}
              {s.top_products.length === 0 && <div className="list-item muted">Sem vendas.</div>}
            </div>

            <div className="section-title">Cancelamentos ({s.cancellations.length})</div>
            <div className="list">
              {s.cancellations.map((c, i) => (
                <div key={i} className="list-item">
                  <span className="grow">
                    <span className="bold">
                      {c.quantity}× {c.product_name}
                    </span>{' '}
                    <span className="muted small">({c.tab_label})</span>
                    <br />
                    <span className="muted small">
                      {fmtTime(c.canceled_at)} · {c.canceled_by ?? '—'} · {c.reason}
                    </span>
                  </span>
                  <span className="money">{brl(c.total_cents)}</span>
                </div>
              ))}
              {s.cancellations.length === 0 && <div className="list-item muted">Nenhum cancelamento.</div>}
            </div>
          </>
        ) : null}
      </div>
    </>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <>
      <span className="muted">{k}</span>
      <span className="money">{v}</span>
    </>
  )
}
