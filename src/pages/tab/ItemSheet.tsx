import { useEffect, useState } from 'react'
import type { TabDetail } from '../../lib/queries'
import { usePeopleNames } from '../../lib/queries'
import { rpc } from '../../lib/supabase'
import { useAction } from '../../lib/useAction'
import { brl } from '../../lib/money'
import type { OrderItem } from '../../lib/types'
import { Button, Chip, Sheet, fmtDateTime } from '../../ui/components'
import { PeoplePicker } from './PeoplePicker'

const REASONS = ['Lançado errado', 'Cliente desistiu', 'Produto acabou', 'Demorou demais']

export function ItemSheet({ item, d, onClose }: { item: OrderItem | null; d: TabDetail; onClose: () => void }) {
  const names = usePeopleNames()
  const { run, pending } = useAction()
  const [who, setWho] = useState<string[]>([])
  const [cancelMode, setCancelMode] = useState(false)
  const [reason, setReason] = useState('')

  useEffect(() => {
    if (item) {
      setWho(item.whole_table ? [] : item.order_item_consumers.map((c) => c.person_id))
      setCancelMode(false)
      setReason('')
    }
  }, [item?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!item) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>

  const isOpen = d.tab.status === 'open'
  const isActive = item.status === 'active'
  const current = item.whole_table ? [] : item.order_item_consumers.map((c) => c.person_id)
  const changed = JSON.stringify([...who].sort()) !== JSON.stringify([...current].sort())
  const hasPeople = d.people.some((p) => !p.removed)

  async function saveWho() {
    const r = await run(() => rpc('set_item_consumers', { p_item_id: item!.id, p_person_ids: who.length ? who : null }), {
      success: 'Atualizado',
    })
    if (r.ok) onClose()
  }

  async function cancel() {
    const r = await run(() => rpc('cancel_item', { p_item_id: item!.id, p_reason: reason.trim() }), { success: 'Item cancelado' })
    if (r.ok) onClose()
  }

  return (
    <Sheet
      open={!!item}
      onClose={onClose}
      title={`${item.quantity}× ${item.product_name}`}
      footer={
        isOpen && isActive ? (
          cancelMode ? (
            <>
              <Button variant="danger" block onClick={cancel} loading={pending} disabled={reason.trim().length < 3}>
                Confirmar cancelamento
              </Button>
              <Button variant="ghost" block onClick={() => setCancelMode(false)}>
                Voltar
              </Button>
            </>
          ) : (
            <>
              {hasPeople && (
                <Button block onClick={saveWho} loading={pending} disabled={!changed}>
                  Salvar quem consumiu
                </Button>
              )}
              <Button variant="secondary" block onClick={() => setCancelMode(true)}>
                Cancelar item
              </Button>
            </>
          )
        ) : undefined
      }
    >
      <div className="kv">
        <span className="muted">Preço unitário</span>
        <span>{brl(item.unit_price_cents)}</span>
        <span className="muted">Total</span>
        <span className="bold">{brl(item.total_cents)}</span>
        <span className="muted">Lançado</span>
        <span>
          {fmtDateTime(item.created_at)}
          {item.created_by && ` · ${names.get(item.created_by) ?? ''}`}
        </span>
      </div>

      {!isActive && (
        <div className="banner banner-danger">
          Cancelado em {fmtDateTime(item.canceled_at)}
          {item.canceled_by && ` por ${names.get(item.canceled_by) ?? '—'}`}.
          <br />
          Motivo: {item.cancel_reason}
        </div>
      )}

      {isOpen && isActive && !cancelMode && <PeoplePicker people={d.people} value={who} onChange={setWho} />}

      {isOpen && isActive && cancelMode && (
        <div className="stack-sm">
          <span className="field-label">Motivo do cancelamento (obrigatório)</span>
          <div className="chips">
            {REASONS.map((r) => (
              <Chip key={r} active={reason === r} onClick={() => setReason(r)}>
                {r}
              </Chip>
            ))}
          </div>
          <input
            value={reason}
            maxLength={200}
            placeholder="Ou escreva o motivo"
            onChange={(e) => setReason(e.target.value)}
            style={{ minHeight: 48, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)', fontSize: 16 }}
          />
          <span className="muted small">O item não é apagado: fica registrado como cancelado. O estoque é devolvido.</span>
        </div>
      )}
    </Sheet>
  )
}
