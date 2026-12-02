import { useState } from 'react'
import { useNow } from '../lib/useNow'
import { Link } from 'react-router-dom'
import { useOrderBoard } from '../lib/queries'
import { rpc } from '../lib/supabase'
import { useAction } from '../lib/useAction'
import { ORDER_STATUS_LABEL, type BoardOrder, type OrderStatus } from '../lib/types'
import { Button, ErrorBox, Loading, PageHeader } from '../ui/components'

const COLUMNS: { status: OrderStatus; next: OrderStatus; action: string; back?: OrderStatus }[] = [
  { status: 'waiting', next: 'preparing', action: 'Começar preparo' },
  { status: 'preparing', next: 'ready', action: 'Marcar pronto', back: 'waiting' },
  { status: 'ready', next: 'delivered', action: 'Entregue', back: 'preparing' },
]

function minutesAgo(iso: string, now: number) {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000))
  if (m < 1) return 'agora'
  if (m < 60) return `há ${m} min`
  return `há ${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`
}

export function OrdersPage() {
  const board = useOrderBoard()
  const [view, setView] = useState<OrderStatus>('waiting')
  const now = useNow()

  // Pedido com todos os itens cancelados não vai para a cozinha
  const orders = (board.data ?? []).filter((o) => o.order_items.some((i) => i.status === 'active'))
  const byStatus = (s: OrderStatus) => orders.filter((o) => o.status === s)

  return (
    <>
      <PageHeader title="Pedidos" sub="Atualiza sozinho a cada 5 segundos" />
      <div className="page page-wide">
        <div className="segmented mobile-only" role="group" aria-label="Status">
          {COLUMNS.map((c) => (
            <button key={c.status} aria-pressed={view === c.status} onClick={() => setView(c.status)}>
              {ORDER_STATUS_LABEL[c.status]} ({byStatus(c.status).length})
            </button>
          ))}
        </div>

        {board.isLoading ? (
          <Loading />
        ) : board.error ? (
          <ErrorBox error={board.error} onRetry={() => board.refetch()} />
        ) : (
          <div className="kanban" data-view={view}>
            {COLUMNS.map((c) => (
              <section key={c.status} className={`kanban-col col-${c.status}`} data-status={c.status} aria-label={ORDER_STATUS_LABEL[c.status]}>
                <header className="kanban-head desktop-only">
                  <span className={`status-pill pill-${c.status}`}>{ORDER_STATUS_LABEL[c.status]}</span>
                  <span className="muted small">{byStatus(c.status).length}</span>
                </header>
                {byStatus(c.status).length === 0 ? (
                  <div className="kanban-empty">Nenhum pedido</div>
                ) : (
                  byStatus(c.status).map((o) => <OrderCard key={o.id} o={o} col={c} now={now} />)
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

function OrderCard({ o, col, now }: { o: BoardOrder; col: (typeof COLUMNS)[number]; now: number }) {
  const { run, pending } = useAction()
  const people = o.tabs?.tab_people ?? []
  const who = (ids: { person_id: string }[], whole: boolean) =>
    whole ? '' : ids.map((c) => people.find((p) => p.id === c.person_id)?.name).filter(Boolean).join(', ')
  const age = Math.floor((now - new Date(o.created_at).getTime()) / 60000)
  const late = o.status !== 'ready' && age >= 20

  const setStatus = (s: OrderStatus) => run(() => rpc('set_order_status', { p_order_id: o.id, p_status: s }))

  return (
    <article className={`order-card ${late ? 'late' : ''}`}>
      <div className="row-between">
        <span className="order-num">#{o.number}</span>
        <span className={`small ${late ? 'late-text' : 'muted'}`}>{minutesAgo(o.created_at, now)}</span>
      </div>
      <Link to={`/comanda/${o.tab_id}`} className="order-tab">
        {o.tabs?.label ?? 'Comanda'}
      </Link>
      <ul className="order-items">
        {o.order_items.map((i) => (
          <li key={i.id} className={i.status === 'canceled' ? 'strike muted' : ''}>
            <b>{i.quantity}×</b> {i.product_name}
            {who(i.order_item_consumers, i.whole_table) && <span className="muted small"> · {who(i.order_item_consumers, i.whole_table)}</span>}
            {i.status === 'canceled' && <span className="badge badge-danger" style={{ marginLeft: 6 }}>cancelado</span>}
          </li>
        ))}
      </ul>
      <div className="row">
        {col.back && (
          <Button variant="secondary" className="btn-sm" disabled={pending} onClick={() => setStatus(col.back!)} aria-label="Voltar status">
            ←
          </Button>
        )}
        <Button className="btn-sm grow" loading={pending} onClick={() => setStatus(col.next)}>
          {col.action}
        </Button>
      </div>
    </article>
  )
}
