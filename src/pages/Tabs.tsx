import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuthed } from '../lib/session'
import { useClosedTabs, useOpenCash, useOpenTabs } from '../lib/queries'
import { tabLabel, tabNumber } from '../lib/tabNumbers'
import type { TabBalance } from '../lib/types'
import { rpc, logoUrl } from '../lib/supabase'
import { useAction } from '../lib/useAction'
import { brl } from '../lib/money'
import { elapsed, useNow } from '../lib/useNow'
import { toast } from '../ui/toast'
import { Button, Chip, ErrorBox, Loading, Money, PageHeader, Sheet, fmtDateTime } from '../ui/components'

type Filter = 'all' | 'busy' | 'paying' | 'free'
type Card = { key: string; label: string; t?: TabBalance }

/** Livre (verde), ocupada (amarelo) ou pagando (roxo: já recebeu parte). */
const statusOf = (c: Card): Exclude<Filter, 'all'> => (!c.t ? 'free' : c.t.paid_cents > 0 && c.t.balance_cents > 0 ? 'paying' : 'busy')

export function TabsPage() {
  const { establishment } = useAuthed()
  const nav = useNavigate()
  const open = useOpenTabs()
  const cash = useOpenCash()
  const now = useNow()
  const [showClosed, setShowClosed] = useState(false)
  const closed = useClosedTabs(showClosed)
  const [newOpen, setNewOpen] = useState(false)
  const [presetLabel, setPresetLabel] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const logo = logoUrl(establishment.logo_path)
  const count = establishment.tab_count ?? 50

  // Grade fixa 01..N; comandas abertas com nome (ou número acima de N) aparecem depois.
  const byNumber = new Map<number, TabBalance>()
  const extras: TabBalance[] = []
  for (const t of open.data ?? []) {
    const n = tabNumber(t.label)
    if (n !== null && n <= count && !byNumber.has(n)) byNumber.set(n, t)
    else extras.push(t)
  }
  extras.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { numeric: true, sensitivity: 'base' }))
  const cards: Card[] = [
    ...Array.from({ length: count }, (_, i) => ({ key: `n${i + 1}`, label: tabLabel(i + 1), t: byNumber.get(i + 1) })),
    ...extras.map((t) => ({ key: t.tab_id, label: t.label, t })),
  ]
  const counts = { busy: 0, paying: 0, free: 0 }
  for (const c of cards) counts[statusOf(c)]++
  const shown = cards.filter((c) => filter === 'all' || statusOf(c) === filter)
  const total = (open.data ?? []).reduce((s, t) => s + t.balance_cents, 0)

  function openNew(label = '') {
    setPresetLabel(label)
    setNewOpen(true)
  }

  /** Identificador + Enter: abre a comanda ocupada ou inicia uma livre. */
  function search(e: FormEvent) {
    e.preventDefault()
    const q = query.trim()
    if (!q) return
    const n = tabNumber(q)
    const found = cards.find((c) => (n !== null ? tabNumber(c.label) === n : c.label.toLowerCase() === q.toLowerCase()))
    setQuery('')
    if (found?.t) return nav(`/comanda/${found.t.tab_id}`)
    if (found) return openNew(found.label)
    if (n !== null) return openNew(tabLabel(n))
    toast(`Nenhuma comanda "${q}" aberta. Abrindo uma nova com esse nome.`, 'info')
    openNew(q)
  }

  return (
    <>
      <PageHeader
        title="Comandas"
        sub={establishment.name}
        right={logo ? <img src={logo} alt="" className="head-logo mobile-only" /> : undefined}
      />
      <div className="page">
        <form className="id-search" onSubmit={search} role="search">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Identificador (nº ou nome)"
            inputMode="text"
            enterKeyHint="go"
            autoComplete="off"
            aria-label="Identificador da comanda"
          />
          <button type="submit">Buscar</button>
        </form>

        <div className="summary-strip">
          <span>
            <b>{counts.busy + counts.paying}</b> ocupadas de {cards.length}
          </span>
          <span>
            A receber <b>{brl(total)}</b>
          </span>
          <Link to="/caixa" className={`cash-chip ${cash.data?.session ? 'on' : 'off'}`}>
            Caixa {cash.isLoading ? '…' : cash.data?.session ? 'aberto' : 'fechado'}
          </Link>
        </div>

        {open.isLoading ? (
          <Loading />
        ) : open.error ? (
          <ErrorBox error={open.error} onRetry={() => open.refetch()} />
        ) : (
          <>
            <div className="chips chips-scroll">
              <Chip active={filter === 'all'} onClick={() => setFilter('all')}>
                Todas {cards.length}
              </Chip>
              <Chip active={filter === 'free'} onClick={() => setFilter('free')}>
                <span className="legend legend-free" /> Livres {counts.free}
              </Chip>
              <Chip active={filter === 'busy'} onClick={() => setFilter('busy')}>
                <span className="legend legend-busy" /> Ocupadas {counts.busy}
              </Chip>
              <Chip active={filter === 'paying'} onClick={() => setFilter('paying')}>
                <span className="legend legend-paying" /> Pagando {counts.paying}
              </Chip>
            </div>
            <div className="mesa-grid">
              {shown.map((c) => {
                const st = statusOf(c)
                return c.t ? (
                  <Link
                    key={c.key}
                    to={`/comanda/${c.t.tab_id}`}
                    className={`mesa mesa-${st}`}
                    aria-label={`Comanda ${c.label}, ${st === 'paying' ? 'pagando' : 'ocupada'}, aberta há ${elapsed(c.t.opened_at, now)}, ${brl(c.t.balance_cents)}`}
                  >
                    <span className="mesa-num">{c.label}</span>
                    <span className="mesa-main">{elapsed(c.t.opened_at, now)}</span>
                    <span className="mesa-sub">{brl(c.t.balance_cents)}</span>
                  </Link>
                ) : (
                  <button key={c.key} type="button" className="mesa mesa-free" onClick={() => openNew(c.label)} aria-label={`Comanda ${c.label}, livre`}>
                    <span className="mesa-num">{c.label}</span>
                    <span className="mesa-main">LIVRE</span>
                  </button>
                )
              })}
            </div>
          </>
        )}

        {cash.data && !cash.data.session && (
          <div className="banner banner-warn">Caixa fechado: pagamentos só podem ser recebidos com o caixa aberto.</div>
        )}

        <Button variant="ghost" onClick={() => setShowClosed((v) => !v)}>
          {showClosed ? 'Ocultar fechadas' : 'Ver comandas fechadas'}
        </Button>
        {showClosed &&
          (closed.isLoading ? (
            <Loading />
          ) : (
            <div className="list">
              {(closed.data ?? []).map((t) => (
                <Link key={t.tab_id} to={`/comanda/${t.tab_id}`} className="list-item" style={{ color: 'inherit', textDecoration: 'none' }}>
                  <span className="grow">
                    <span className="bold">{t.label}</span>
                    <br />
                    <span className="muted small">Fechada {fmtDateTime(t.closed_at)}</span>
                  </span>
                  <Money cents={t.gross_cents - t.discount_cents} />
                </Link>
              ))}
              {closed.data?.length === 0 && <div className="list-item muted">Nenhuma comanda fechada.</div>}
            </div>
          ))}
      </div>

      <div className="fab-bar">
        <Button onClick={() => openNew()}>+ Abrir comanda</Button>
      </div>
      <NewTabSheet open={newOpen} initialLabel={presetLabel} onClose={() => setNewOpen(false)} />
    </>
  )
}

function NewTabSheet({ open, onClose, initialLabel }: { open: boolean; onClose: () => void; initialLabel: string }) {
  const nav = useNavigate()
  const { run, pending } = useAction()
  const [label, setLabel] = useState('')
  const [client, setClient] = useState('')

  // Ao abrir pela mesa livre, já vem com o número da mesa
  useEffect(() => {
    if (open) {
      setLabel(initialLabel)
      setClient('')
    }
  }, [open, initialLabel])

  async function submit() {
    if (!label.trim()) return
    const people = client.trim() ? [client.trim()] : []
    const r = await run(() => rpc<string>('open_tab', { p_label: label.trim(), p_people: people }), { success: 'Comanda aberta' })
    if (r.ok && r.data) {
      setLabel('')
      setClient('')
      onClose()
      nav(`/comanda/${r.data}`)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Abrir comanda"
      footer={
        <Button block onClick={submit} loading={pending} disabled={!label.trim()}>
          Abrir
        </Button>
      }
    >
      <label className="field">
        <span className="field-label">Número da mesa</span>
        <input autoFocus={!initialLabel} value={label} maxLength={40} placeholder="Ex.: Mesa 5" onChange={(e) => setLabel(e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">Nome do cliente (opcional)</span>
        <input
          value={client}
          maxLength={40}
          placeholder="Nome"
          autoFocus={!!initialLabel}
          autoComplete="off"
          enterKeyHint="go"
          onChange={(e) => setClient(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              submit()
            }
          }}
        />
      </label>
    </Sheet>
  )
}
