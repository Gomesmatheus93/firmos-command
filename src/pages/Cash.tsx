import { useState } from 'react'
import { useCashHistory, useOpenCash, useOpenTabs, usePeopleNames } from '../lib/queries'
import { useAuthed } from '../lib/session'
import { rpc } from '../lib/supabase'
import { useAction } from '../lib/useAction'
import { brl } from '../lib/money'
import type { CashSession } from '../lib/types'
import { Button, ErrorBox, Loading, Money, MoneyInput, PageHeader, Sheet, fmtDateTime, fmtTime } from '../ui/components'

export function CashPage() {
  const { canCash } = useAuthed()
  const cash = useOpenCash()
  const history = useCashHistory()
  const names = usePeopleNames()
  const [openSheet, setOpenSheet] = useState(false)
  const [mv, setMv] = useState<'withdrawal' | 'supply' | null>(null)
  const [closing, setClosing] = useState(false)
  const [lastClosed, setLastClosed] = useState<CashSession | null>(null)

  const s = cash.data?.session
  const sum = cash.data?.summary

  return (
    <>
      <PageHeader title="Caixa" sub={s ? `Aberto ${fmtDateTime(s.opened_at)}` : 'Fechado'} />
      <div className="page">
        {cash.isLoading ? (
          <Loading />
        ) : cash.error ? (
          <ErrorBox error={cash.error} onRetry={() => cash.refetch()} />
        ) : !s ? (
          <>
            {lastClosed && <ClosedResult session={lastClosed} />}
            <div className="card stack center">
              <p className="bold">Caixa fechado</p>
              <p className="muted small">Sem caixa aberto não é possível receber pagamentos.</p>
              {canCash ? (
                <Button block onClick={() => setOpenSheet(true)}>
                  Abrir caixa
                </Button>
              ) : (
                <p className="muted small">Peça ao administrador para abrir o caixa.</p>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="card stack-sm">
              <span className="muted small">Dinheiro esperado na gaveta</span>
              <Money cents={sum?.expected_cents ?? 0} className="big" />
            </div>
            <div className="card kv">
              <span className="muted">Troco inicial</span>
              <Money cents={sum?.opening_cents ?? 0} />
              <span className="muted">Recebido em dinheiro</span>
              <Money cents={sum?.cash_cents ?? 0} />
              <span className="muted">Suprimentos</span>
              <Money cents={sum?.supply_cents ?? 0} />
              <span className="muted">Sangrias</span>
              <Money cents={-(sum?.withdrawal_cents ?? 0)} />
              <span className="muted">Pix</span>
              <Money cents={sum?.pix_cents ?? 0} />
              <span className="muted">Cartão</span>
              <Money cents={sum?.card_cents ?? 0} />
              <span className="total">Total recebido</span>
              <span className="total">
                <Money cents={(sum?.cash_cents ?? 0) + (sum?.pix_cents ?? 0) + (sum?.card_cents ?? 0)} />
              </span>
            </div>

            {canCash && (
              <div className="row">
                <Button variant="secondary" className="grow" onClick={() => setMv('withdrawal')}>
                  Sangria
                </Button>
                <Button variant="secondary" className="grow" onClick={() => setMv('supply')}>
                  Suprimento
                </Button>
              </div>
            )}

            {(cash.data?.movements.length ?? 0) > 0 && (
              <>
                <div className="section-title">Movimentos</div>
                <div className="list">
                  {cash.data!.movements.map((m) => (
                    <div key={m.id} className="list-item">
                      <span className="grow">
                        <span className="bold">{m.kind === 'withdrawal' ? 'Sangria' : 'Suprimento'}</span>
                        <br />
                        <span className="muted small">
                          {fmtTime(m.created_at)} · {m.created_by ? names.get(m.created_by) ?? '' : ''}
                          {m.reason && ` · ${m.reason}`}
                        </span>
                      </span>
                      <Money cents={m.kind === 'withdrawal' ? -m.amount_cents : m.amount_cents} />
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {(history.data?.length ?? 0) > 0 && (
          <>
            <div className="section-title">Caixas anteriores</div>
            <div className="list">
              {history.data!.map((h) => (
                <div key={h.id} className="list-item">
                  <span className="grow">
                    <span className="bold">{fmtDateTime(h.opened_at)} → {fmtTime(h.closed_at)}</span>
                    <br />
                    <span className="muted small">
                      Esperado {brl(h.expected_cents)} · contado {brl(h.counted_cents)}
                      {h.closed_by && ` · ${names.get(h.closed_by) ?? ''}`}
                    </span>
                  </span>
                  <DiffBadge cents={h.difference_cents ?? 0} />
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {s && canCash && (
        <div className="fab-bar">
          <Button variant="danger" onClick={() => setClosing(true)}>
            Fechar caixa
          </Button>
        </div>
      )}

      <OpenCashSheet open={openSheet} onClose={() => setOpenSheet(false)} />
      <MovementSheet kind={mv} onClose={() => setMv(null)} expected={sum?.expected_cents ?? 0} />
      <CloseCashSheet
        open={closing}
        onClose={() => setClosing(false)}
        expected={sum?.expected_cents ?? 0}
        onClosed={(cs) => setLastClosed(cs)}
      />
    </>
  )
}

function DiffBadge({ cents }: { cents: number }) {
  if (cents === 0) return <span className="badge badge-ok">Bateu</span>
  return <span className={`badge ${cents < 0 ? 'badge-danger' : 'badge-warn'}`}>{cents > 0 ? '+' : ''}{brl(cents)}</span>
}

function ClosedResult({ session }: { session: CashSession }) {
  return (
    <div className="card kv">
      <span className="bold">Caixa fechado</span>
      <DiffBadge cents={session.difference_cents ?? 0} />
      <span className="muted">Esperado</span>
      <Money cents={session.expected_cents ?? 0} />
      <span className="muted">Contado</span>
      <Money cents={session.counted_cents ?? 0} />
      <span className="total">Diferença</span>
      <span className="total">
        <Money cents={session.difference_cents ?? 0} />
      </span>
    </div>
  )
}

function OpenCashSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { run, pending } = useAction()
  const [value, setValue] = useState(0)
  async function submit() {
    const r = await run(() => rpc('open_cash', { p_opening_cents: value }), { success: 'Caixa aberto' })
    if (r.ok) onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Abrir caixa" footer={<Button block onClick={submit} loading={pending}>Abrir com {brl(value)}</Button>}>
      <MoneyInput value={value} onChange={setValue} label="Troco inicial (dinheiro na gaveta)" autoFocus />
    </Sheet>
  )
}

function MovementSheet({ kind, onClose, expected }: { kind: 'withdrawal' | 'supply' | null; onClose: () => void; expected: number }) {
  const { run, pending } = useAction()
  const [value, setValue] = useState(0)
  const [reason, setReason] = useState('')
  const label = kind === 'withdrawal' ? 'Sangria' : 'Suprimento'
  const tooMuch = kind === 'withdrawal' && value > expected
  async function submit() {
    const r = await run(() => rpc('cash_movement', { p_kind: kind, p_amount_cents: value, p_reason: reason.trim() || null }), {
      success: `${label} registrada`,
    })
    if (r.ok) {
      setValue(0)
      setReason('')
      onClose()
    }
  }
  return (
    <Sheet
      open={!!kind}
      onClose={onClose}
      title={label}
      footer={
        <Button block onClick={submit} loading={pending} disabled={value <= 0 || tooMuch}>
          Registrar {label.toLowerCase()} de {brl(value)}
        </Button>
      }
    >
      <p className="muted small">
        {kind === 'withdrawal' ? 'Retirada de dinheiro da gaveta (ex.: depósito, pagamento de fornecedor).' : 'Entrada de dinheiro na gaveta (ex.: reforço de troco).'}
      </p>
      <MoneyInput value={value} onChange={setValue} label="Valor" autoFocus />
      {tooMuch && <p className="form-error">Maior que o dinheiro esperado na gaveta ({brl(expected)}).</p>}
      <label className="field">
        <span className="field-label">Motivo</span>
        <input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
      </label>
    </Sheet>
  )
}

function CloseCashSheet({
  open,
  onClose,
  expected,
  onClosed,
}: {
  open: boolean
  onClose: () => void
  expected: number
  onClosed: (s: CashSession) => void
}) {
  const { run, pending } = useAction()
  const openTabs = useOpenTabs()
  const [counted, setCounted] = useState(0)
  const [note, setNote] = useState('')
  const [touched, setTouched] = useState(false)
  const diff = counted - expected
  const pendingTabs = (openTabs.data ?? []).filter((t) => t.balance_cents > 0)

  async function submit() {
    const r = await run(() => rpc<CashSession>('close_cash', { p_counted_cents: counted, p_note: note.trim() || null }), {
      success: 'Caixa fechado',
    })
    if (r.ok && r.data) {
      onClosed(r.data)
      setCounted(0)
      setNote('')
      setTouched(false)
      onClose()
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Fechar caixa"
      footer={
        <Button variant="danger" block onClick={submit} loading={pending} disabled={!touched}>
          Fechar caixa
        </Button>
      }
    >
      {pendingTabs.length > 0 && (
        <div className="banner banner-warn">
          Há {pendingTabs.length} comanda(s) aberta(s) com saldo. Elas continuam abertas e poderão receber no próximo caixa.
        </div>
      )}
      <MoneyInput
        value={counted}
        onChange={(v) => {
          setCounted(v)
          setTouched(true)
        }}
        label="Dinheiro contado na gaveta"
        autoFocus
      />
      {touched && (
        <div className="card kv">
          <span className="muted">Esperado</span>
          <Money cents={expected} />
          <span className="muted">Contado</span>
          <Money cents={counted} />
          <span className="total">Diferença</span>
          <span className="total">
            <DiffBadge cents={diff} />
          </span>
        </div>
      )}
      <label className="field">
        <span className="field-label">Observação</span>
        <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
      </label>
    </Sheet>
  )
}
