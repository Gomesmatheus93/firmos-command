import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useTab, type TabDetail } from '../lib/queries'
import { useAuthed } from '../lib/session'
import { rpc } from '../lib/supabase'
import { useAction } from '../lib/useAction'
import { brl } from '../lib/money'
import { ORDER_STATUS_LABEL, type OrderItem } from '../lib/types'
import { Button, Chip, Empty, ErrorBox, Loading, Money, PageHeader, Sheet, fmtDateTime, fmtTime } from '../ui/components'
import { IconPlus } from '../ui/icons'
import { AddItemSheet } from './tab/AddItemSheet'
import { ItemSheet } from './tab/ItemSheet'
import { Account } from './tab/Account'

export function consumersLabel(item: OrderItem, d: TabDetail) {
  if (item.whole_table) return d.people.filter((p) => !p.removed).length ? 'Mesa toda' : ''
  const names = item.order_item_consumers.map((c) => d.people.find((p) => p.id === c.person_id)?.name ?? '?')
  return names.join(', ')
}

export function TabPage() {
  const { id = '' } = useParams()
  const tab = useTab(id)
  const { isAdmin } = useAuthed()
  const { run, pending } = useAction()
  const [view, setView] = useState<'items' | 'account'>('items')
  const [addOpen, setAddOpen] = useState(false)
  const [selected, setSelected] = useState<string[]>([]) // pessoas selecionadas (fica entre lançamentos)
  const [itemId, setItemId] = useState<string | null>(null)
  const [personOpen, setPersonOpen] = useState(false)
  const [showCanceled, setShowCanceled] = useState(false)

  if (tab.isLoading) return <><PageHeader title="Comanda" back="/" /><Loading /></>
  if (tab.error) return <><PageHeader title="Comanda" back="/" /><ErrorBox error={tab.error} onRetry={() => tab.refetch()} /></>
  const d = tab.data
  if (!d) return <><PageHeader title="Comanda" back="/" /><Empty>Comanda não encontrada.</Empty></>

  const isOpen = d.tab.status === 'open'
  const people = d.people.filter((p) => !p.removed)
  const active = d.items.filter((i) => i.status === 'active')
  const canceled = d.items.filter((i) => i.status === 'canceled')
  const item = d.items.find((i) => i.id === itemId) ?? null
  const split = new Map(d.split.map((s) => [s.person_id, s]))

  return (
    <>
      <PageHeader
        title={d.tab.label}
        back="/"
        sub={
          <>
            Total {brl(d.totals.net_cents)} · Saldo <b>{brl(d.totals.balance_cents)}</b>
          </>
        }
      />
      <div className="page">
        {!isOpen && (
          <div className="banner banner-ok row-between">
            <span>Comanda fechada em {fmtDateTime(d.tab.closed_at)}</span>
            {isAdmin && (
              <Button variant="secondary" className="btn-sm" loading={pending} onClick={() => run(() => rpc('reopen_tab', { p_tab_id: d.tab.id }), { success: 'Comanda reaberta' })}>
                Reabrir
              </Button>
            )}
          </div>
        )}

        <div className="segmented mobile-only" role="group">
          <button aria-pressed={view === 'items'} onClick={() => setView('items')}>
            Pedidos ({active.reduce((s, i) => s + i.quantity, 0)})
          </button>
          <button aria-pressed={view === 'account'} onClick={() => setView('account')}>
            Conta
          </button>
        </div>

        <div className="tab-layout" data-view={view}>
          <section className="tab-pane tab-pane-items stack" aria-label="Pedidos">
            <div className="pane-head desktop-only">
              <h2>Pedidos</h2>
              {isOpen && (
                <Button className="btn-sm" onClick={() => setAddOpen(true)}>
                  <IconPlus size={16} /> Lançar itens
                </Button>
              )}
            </div>
            <div className="chips">
              {people.map((p) => (
                <Chip
                  key={p.id}
                  disabled={!isOpen}
                  onClick={() => {
                    setSelected([p.id])
                    setAddOpen(true)
                  }}
                >
                  {p.name} <span className="chip-meta">{brl(split.get(p.id)?.balance_cents ?? 0)}</span>
                </Chip>
              ))}
              {isOpen && <Chip onClick={() => setPersonOpen(true)}>+ Pessoa</Chip>}
            </div>

            {active.length === 0 ? (
              <Empty>Nenhum item lançado.</Empty>
            ) : (
              <div className="list">
                {active.map((i) => (
                  <button key={i.id} className="list-item" onClick={() => setItemId(i.id)}>
                    <span className="qty-pill">{i.quantity}×</span>
                    <span className="grow">
                      <span className="bold">{i.product_name}</span>
                      <br />
                      <span className="muted small">
                        {consumersLabel(i, d) || ' '} · {fmtTime(i.created_at)}
                      </span>
                    </span>
                    <span className="item-right">
                      <Money cents={i.total_cents} className="bold" />
                      {i.orders && i.orders.status !== 'delivered' && (
                        <span className={`status-pill pill-${i.orders.status}`}>{ORDER_STATUS_LABEL[i.orders.status]}</span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {canceled.length > 0 && (
              <>
                <Button variant="ghost" onClick={() => setShowCanceled((v) => !v)}>
                  {showCanceled ? 'Ocultar' : 'Ver'} cancelados ({canceled.length})
                </Button>
                {showCanceled && (
                  <div className="list">
                    {canceled.map((i) => (
                      <button key={i.id} className="list-item" onClick={() => setItemId(i.id)}>
                        <span className="grow">
                          <span className="strike">
                            {i.quantity}× {i.product_name}
                          </span>
                          <br />
                          <span className="muted small">Motivo: {i.cancel_reason}</span>
                        </span>
                        <Money cents={i.total_cents} className="strike muted" />
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {isOpen && (
              <div className="fab-bar mobile-only">
                <Button onClick={() => setAddOpen(true)}>+ Lançar itens</Button>
              </div>
            )}
          </section>

          <section className="tab-pane tab-pane-account stack" aria-label="Conta">
            <div className="pane-head desktop-only">
              <h2>Conta</h2>
            </div>
            <Account d={d} />
          </section>
        </div>
      </div>

      {isOpen && (
        <AddItemSheet open={addOpen} onClose={() => setAddOpen(false)} d={d} selected={selected} setSelected={setSelected} />
      )}
      <ItemSheet item={item} d={d} onClose={() => setItemId(null)} />
      <AddPersonSheet open={personOpen} onClose={() => setPersonOpen(false)} tabId={d.tab.id} />
    </>
  )
}

function AddPersonSheet({ open, onClose, tabId }: { open: boolean; onClose: () => void; tabId: string }) {
  const [name, setName] = useState('')
  const { run, pending } = useAction()
  async function submit() {
    const r = await run(() => rpc('add_person', { p_tab_id: tabId, p_name: name.trim() }), { success: 'Pessoa adicionada' })
    if (r.ok) {
      setName('')
      onClose()
    }
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Adicionar pessoa"
      footer={
        <Button block onClick={submit} loading={pending} disabled={!name.trim()}>
          Adicionar
        </Button>
      }
    >
      <label className="field">
        <span className="field-label">Nome</span>
        <input
          autoFocus
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && name.trim() && submit()}
        />
      </label>
      <p className="muted small">Itens da "mesa toda" passam a ser divididos também com esta pessoa.</p>
    </Sheet>
  )
}
