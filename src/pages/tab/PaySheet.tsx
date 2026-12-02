import { useEffect, useState } from 'react'
import { rpc } from '../../lib/supabase'
import { newRequestId, useAction } from '../../lib/useAction'
import { brl, cashSuggestions, change } from '../../lib/money'
import { METHOD_LABEL, type PayMethod } from '../../lib/types'
import { Button, Chip, MoneyInput, Sheet } from '../../ui/components'

export interface PayTarget {
  personId: string | null
  name: string
  maxCents: number
}

export function PaySheet({ target, tabId, onClose }: { target: PayTarget | null; tabId: string; onClose: () => void }) {
  const { run, pending } = useAction()
  const [amount, setAmount] = useState(0)
  const [method, setMethod] = useState<PayMethod>('pix')
  const [received, setReceived] = useState(0)
  const [requestId, setRequestId] = useState(newRequestId)

  useEffect(() => {
    if (target) {
      setAmount(target.maxCents)
      setReceived(target.maxCents)
      setMethod('pix')
      setRequestId(newRequestId())
    }
  }, [target])

  // Se o valor muda, o "recebido" acompanha quando ainda era igual ao valor
  function changeAmount(v: number) {
    if (received === amount || received < v) setReceived(v)
    setAmount(v)
  }

  if (!target) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>

  const tooMuch = amount > target.maxCents
  const lowCash = method === 'cash' && received < amount
  const invalid = amount <= 0 || tooMuch || lowCash

  async function submit() {
    const r = await run(
      () =>
        rpc('add_payment', {
          p_tab_id: tabId,
          p_method: method,
          p_amount_cents: amount,
          p_person_id: target!.personId,
          p_received_cents: method === 'cash' ? received : null,
          p_request_id: requestId,
        }),
      {
        success:
          method === 'cash' && received > amount
            ? `Recebido ${brl(amount)} · TROCO ${brl(change(received, amount))}`
            : `Recebido ${brl(amount)} em ${METHOD_LABEL[method]}`,
      },
    )
    if (r.ok) onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Receber · ${target.name}`}
      footer={
        <>
          {method === 'cash' && received > amount && (
            <div className="row-between big">
              <span>Troco</span>
              <span className="money">{brl(change(received, amount))}</span>
            </div>
          )}
          <Button block onClick={submit} loading={pending} disabled={invalid}>
            Confirmar {brl(amount)} em {METHOD_LABEL[method]}
          </Button>
        </>
      }
    >
      <MoneyInput value={amount} onChange={changeAmount} label={`Valor (falta ${brl(target.maxCents)})`} />
      {tooMuch && <p className="form-error">Maior que o saldo ({brl(target.maxCents)}).</p>}
      {amount !== target.maxCents && (
        <Chip onClick={() => changeAmount(target.maxCents)}>Valor total {brl(target.maxCents)}</Chip>
      )}

      <div className="pay-methods" role="group" aria-label="Forma de pagamento">
        {(['pix', 'cash', 'card'] as PayMethod[]).map((m) => (
          <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}>
            {METHOD_LABEL[m]}
          </button>
        ))}
      </div>

      {method === 'cash' && (
        <>
          <MoneyInput value={received} onChange={setReceived} label="Valor entregue pelo cliente" />
          <div className="chips">
            {cashSuggestions(amount).map((v) => (
              <Chip key={v} active={received === v} onClick={() => setReceived(v)}>
                {v === amount ? 'Exato' : brl(v)}
              </Chip>
            ))}
          </div>
          {lowCash && <p className="form-error">Valor entregue menor que o valor a pagar.</p>}
        </>
      )}
    </Sheet>
  )
}
