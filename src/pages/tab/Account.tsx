import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { TabDetail } from '../../lib/queries'
import { useOpenCash, usePeopleNames } from '../../lib/queries'
import { useAuthed } from '../../lib/session'
import { rpc } from '../../lib/supabase'
import { useAction } from '../../lib/useAction'
import { brl } from '../../lib/money'
import { METHOD_LABEL, type Payment } from '../../lib/types'
import { Button, Chip, MoneyInput, Money, Sheet, fmtTime } from '../../ui/components'
import { PaySheet, type PayTarget } from './PaySheet'

export function Account({ d }: { d: TabDetail }) {
  const nav = useNavigate()
  const { isAdmin } = useAuthed()
  const cash = useOpenCash()
  const names = usePeopleNames()
  const { run, pending } = useAction()
  const [payTarget, setPayTarget] = useState<PayTarget | null>(null)
  const [discountOpen, setDiscountOpen] = useState(false)
  const [reversing, setReversing] = useState<Payment | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  const isOpen = d.tab.status === 'open'
  const t = d.totals
  const hasPeople = d.people.some((p) => !p.removed)
  const openSessionId = cash.data?.session?.id ?? null
  const personName = (id: string | null) => (id ? d.people.find((p) => p.id === id)?.name ?? '—' : 'Geral')
  const generalPaid = d.payments.filter((p) => p.status === 'active' && !p.person_id).reduce((s, p) => s + p.amount_cents, 0)

  async function closeTab() {
    const r = await run(() => rpc('close_tab', { p_tab_id: d.tab.id }), { success: 'Comanda fechada' })
    if (r.ok) nav('/')
  }

  async function removePerson(id: string) {
    await run(() => rpc('remove_person', { p_person_id: id }), { success: 'Pessoa removida' })
  }

  /** Itens da pessoa, com a parte aproximada de cada um (o total exato vem do banco). */
  function personItems(personId: string) {
    const n = d.people.filter((p) => !p.removed).length
    return d.items
      .filter((i) => i.status === 'active' && (i.whole_table || i.order_item_consumers.some((c) => c.person_id === personId)))
      .map((i) => {
        const k = i.whole_table ? n : i.order_item_consumers.length
        return { id: i.id, label: `${i.quantity}× ${i.product_name}`, share: k > 1 ? `1/${k} de ${brl(i.total_cents)}` : '', cents: Math.round(i.total_cents / k) }
      })
  }

  return (
    <>
      <div className="card kv">
        <span className="muted">Consumo</span>
        <Money cents={t.gross_cents} />
        <span className="muted">
          Desconto
          {isAdmin && isOpen && (
            <button className="btn-ghost" style={{ border: 0, background: 'none', color: 'var(--brand)', fontWeight: 600, marginLeft: 6 }} onClick={() => setDiscountOpen(true)}>
              {t.discount_cents ? 'alterar' : 'dar desconto'}
            </button>
          )}
        </span>
        <Money cents={-t.discount_cents} />
        <span className="muted">Total</span>
        <Money cents={t.net_cents} />
        <span className="muted">Pago</span>
        <Money cents={t.paid_cents} />
        <span className="total">Saldo</span>
        <span className="total">
          <Money cents={t.balance_cents} />
        </span>
      </div>

      {isOpen && !cash.isLoading && !openSessionId && (
        <div className="banner banner-warn">O caixa está fechado. Abra o caixa para receber pagamentos.</div>
      )}

      <div className="section-title">{hasPeople ? 'Por pessoa' : 'Conta'}</div>
      {d.split.map((s) => {
        const key = s.person_id ?? 'mesa'
        const done = s.balance_cents <= 0 && s.net_cents > 0
        return (
          <div key={key} className={`card person-card ${done ? 'paid' : ''}`}>
            <div className="row-between">
              <button className="grow" style={{ border: 0, background: 'none', padding: 0, textAlign: 'left' }} onClick={() => setExpanded(expanded === key ? null : key)}>
                <span className="bold">{s.person_name}</span>{' '}
                {done ? <span className="badge badge-ok">Pago</span> : null}
                <br />
                <span className="muted small">
                  Consumo {brl(s.net_cents)}
                  {s.discount_cents > 0 && ` (desc. ${brl(s.discount_cents)})`} · pago {brl(s.paid_cents)}
                </span>
              </button>
              <div style={{ textAlign: 'right' }}>
                <div className="muted small">Falta</div>
                <Money cents={s.balance_cents} className="bold" />
              </div>
            </div>
            {expanded === key && s.person_id && (
              <div className="stack-sm small">
                {personItems(s.person_id).map((i) => (
                  <div key={i.id} className="row-between">
                    <span>
                      {i.label} {i.share && <span className="muted">({i.share})</span>}
                    </span>
                    <span className="muted">≈ {brl(i.cents)}</span>
                  </div>
                ))}
                {personItems(s.person_id).length === 0 && <span className="muted">Sem itens.</span>}
              </div>
            )}
            {isOpen && (
              <div className="row">
                {s.balance_cents > 0 && (
                  <Button
                    className="btn-sm grow"
                    disabled={!openSessionId}
                    onClick={() =>
                      setPayTarget({
                        personId: s.person_id,
                        name: s.person_name,
                        maxCents: Math.min(s.balance_cents, t.balance_cents),
                      })
                    }
                  >
                    Receber {brl(Math.min(s.balance_cents, t.balance_cents))}
                  </Button>
                )}
                {s.person_id && s.gross_cents === 0 && s.paid_cents === 0 && (
                  <Button variant="ghost" className="btn-sm" loading={pending} onClick={() => removePerson(s.person_id!)}>
                    Remover
                  </Button>
                )}
              </div>
            )}
          </div>
        )
      })}

      {hasPeople && (generalPaid > 0 || (isOpen && t.balance_cents > 0)) && (
        <div className="card row-between">
          <span className="grow">
            <span className="bold">Pagamento geral</span>
            <br />
            <span className="muted small">Abate do total da mesa{generalPaid > 0 ? ` · pago ${brl(generalPaid)}` : ''}</span>
          </span>
          {isOpen && t.balance_cents > 0 && (
            <Button
              variant="secondary"
              className="btn-sm"
              disabled={!openSessionId}
              onClick={() => setPayTarget({ personId: null, name: 'Pagamento geral', maxCents: t.balance_cents })}
            >
              Receber
            </Button>
          )}
        </div>
      )}

      {d.payments.length > 0 && (
        <>
          <div className="section-title">Pagamentos</div>
          <div className="list">
            {d.payments.map((p) => (
              <div key={p.id} className="list-item">
                <span className="grow">
                  <span className={`bold ${p.status === 'reversed' ? 'strike' : ''}`}>
                    {METHOD_LABEL[p.method]} · {personName(p.person_id)}
                  </span>
                  <br />
                  <span className="muted small">
                    {fmtTime(p.created_at)}
                    {p.created_by && ` · ${names.get(p.created_by) ?? ''}`}
                    {p.method === 'cash' && p.received_cents != null && ` · recebeu ${brl(p.received_cents)}, troco ${brl(p.change_cents)}`}
                    {p.status === 'reversed' && ` · ESTORNADO: ${p.reverse_reason}`}
                  </span>
                </span>
                <span style={{ textAlign: 'right' }}>
                  <Money cents={p.amount_cents} className={p.status === 'reversed' ? 'strike muted' : ''} />
                  {isAdmin && isOpen && p.status === 'active' && p.cash_session_id === openSessionId && (
                    <>
                      <br />
                      <button style={{ border: 0, background: 'none', color: 'var(--danger)', fontSize: '0.85rem', padding: '6px 0' }} onClick={() => setReversing(p)}>
                        Estornar
                      </button>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {isOpen && (
        <div className="fab-bar fab-pane">
          {t.balance_cents === 0 ? (
            <Button onClick={closeTab} loading={pending}>
              Fechar comanda
            </Button>
          ) : t.balance_cents > 0 ? (
            <Button
              disabled={!openSessionId}
              onClick={() => setPayTarget({ personId: null, name: hasPeople ? 'Pagamento geral' : 'Mesa', maxCents: t.balance_cents })}
            >
              Receber tudo · {brl(t.balance_cents)}
            </Button>
          ) : (
            <Button variant="secondary" disabled>
              Pago a mais: {brl(-t.balance_cents)}
            </Button>
          )}
        </div>
      )}

      <PaySheet target={payTarget} tabId={d.tab.id} onClose={() => setPayTarget(null)} />
      <DiscountSheet open={discountOpen} onClose={() => setDiscountOpen(false)} d={d} />
      <ReverseSheet payment={reversing} onClose={() => setReversing(null)} />
    </>
  )
}

function DiscountSheet({ open, onClose, d }: { open: boolean; onClose: () => void; d: TabDetail }) {
  const { run, pending } = useAction()
  const [value, setValue] = useState(d.tab.discount_cents)
  const gross = d.totals.gross_cents
  async function save() {
    const r = await run(() => rpc('set_discount', { p_tab_id: d.tab.id, p_discount_cents: value }), { success: 'Desconto aplicado' })
    if (r.ok) onClose()
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Desconto"
      footer={
        <Button block onClick={save} loading={pending} disabled={value > gross}>
          Aplicar desconto
        </Button>
      }
    >
      <MoneyInput value={value} onChange={setValue} label={`Desconto sobre ${brl(gross)}`} autoFocus />
      <div className="chips">
        {[5, 10, 15, 20].map((pct) => (
          <Chip key={pct} onClick={() => setValue(Math.floor((gross * pct) / 100))}>
            {pct}%
          </Chip>
        ))}
        <Chip onClick={() => setValue(0)}>Sem desconto</Chip>
      </div>
      {value > gross && <p className="form-error">O desconto não pode passar do consumo.</p>}
      <p className="muted small">O desconto é dividido entre as pessoas proporcionalmente ao consumo de cada uma.</p>
    </Sheet>
  )
}

function ReverseSheet({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  const { run, pending } = useAction()
  const [reason, setReason] = useState('')
  async function submit() {
    const r = await run(() => rpc('reverse_payment', { p_payment_id: payment!.id, p_reason: reason.trim() }), { success: 'Pagamento estornado' })
    if (r.ok) {
      setReason('')
      onClose()
    }
  }
  return (
    <Sheet
      open={!!payment}
      onClose={onClose}
      title="Estornar pagamento"
      footer={
        <Button variant="danger" block onClick={submit} loading={pending} disabled={reason.trim().length < 3}>
          Estornar {payment ? brl(payment.amount_cents) : ''}
        </Button>
      }
    >
      {payment && (
        <p>
          {METHOD_LABEL[payment.method]} de {brl(payment.amount_cents)} às {fmtTime(payment.created_at)}.
          {payment.method === 'cash' && ' O valor sai do dinheiro esperado no caixa.'}
        </p>
      )}
      <label className="field">
        <span className="field-label">Motivo (obrigatório)</span>
        <input autoFocus value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
      </label>
    </Sheet>
  )
}
