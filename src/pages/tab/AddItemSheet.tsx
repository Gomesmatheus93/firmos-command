import { useMemo, useState } from 'react'
import type { TabDetail } from '../../lib/queries'
import { useProducts } from '../../lib/queries'
import { rpc } from '../../lib/supabase'
import { newRequestId, useAction } from '../../lib/useAction'
import { brl } from '../../lib/money'
import { Button, Chip, Loading, Sheet, Stepper } from '../../ui/components'
import { PeoplePicker } from './PeoplePicker'

/** Uma linha do carrinho: produto + quem consumiu. */
interface CartLine {
  key: string
  productId: string
  name: string
  price: number
  qty: number
  people: string[] // vazio = mesa toda
  requestId: string // fixo por linha: reenvio não duplica
}

const lineKey = (productId: string, people: string[]) => `${productId}|${[...people].sort().join(',')}`

export function AddItemSheet({
  open,
  onClose,
  d,
  selected,
  setSelected,
}: {
  open: boolean
  onClose: () => void
  d: TabDetail
  selected: string[]
  setSelected: (ids: string[]) => void
}) {
  const products = useProducts()
  const { run, pending } = useAction()
  const [cat, setCat] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  // O carrinho continua guardado se a janela for fechada sem lançar
  const [cart, setCart] = useState<CartLine[]>([])

  const list = (products.data ?? []).filter((p) => !p.archived)
  const categories = useMemo(() => [...new Set(list.map((p) => p.category))], [list])
  const shown = list.filter(
    (p) => (!cat || p.category === cat) && (!search || p.name.toLowerCase().includes(search.toLowerCase())),
  )
  const activePeople = d.people.filter((p) => !p.removed)
  const validSelected = selected.filter((id) => activePeople.some((p) => p.id === id))
  const personName = (id: string) => activePeople.find((p) => p.id === id)?.name ?? '?'
  const whoLabel = (people: string[]) => (people.length ? people.map(personName).join(', ') : activePeople.length ? 'Mesa toda' : '')

  // Remove do carrinho pessoas que saíram da comanda
  const cleanCart = cart.map((l) => ({ ...l, people: l.people.filter((id) => activePeople.some((p) => p.id === id)) }))
  const totalQty = cleanCart.reduce((s, l) => s + l.qty, 0)
  const totalCents = cleanCart.reduce((s, l) => s + l.qty * l.price, 0)
  const qtyByProduct = new Map<string, number>()
  for (const l of cleanCart) qtyByProduct.set(l.productId, (qtyByProduct.get(l.productId) ?? 0) + l.qty)

  function add(p: { id: string; name: string; price_cents: number }) {
    const key = lineKey(p.id, validSelected)
    setCart((c) => {
      const found = c.find((l) => l.key === key)
      if (found) return c.map((l) => (l.key === key ? { ...l, qty: Math.min(99, l.qty + 1) } : l))
      return [...c, { key, productId: p.id, name: p.name, price: p.price_cents, qty: 1, people: validSelected, requestId: newRequestId() }]
    })
  }

  function setQty(key: string, qty: number) {
    setCart((c) => (qty <= 0 ? c.filter((l) => l.key !== key) : c.map((l) => (l.key === key ? { ...l, qty } : l))))
  }

  function close() {
    setSearch('')
    onClose()
  }

  async function launch() {
    if (cleanCart.length === 0) return
    const items = cleanCart.map((l) => ({
      product_id: l.productId,
      quantity: l.qty,
      person_ids: l.people.length ? l.people : null,
      request_id: l.requestId,
    }))
    const r = await run(() => rpc('add_items', { p_tab_id: d.tab.id, p_items: items }), {
      success: `Lançado${totalQty > 1 ? 's' : ''} ${totalQty} ${totalQty === 1 ? 'item' : 'itens'} · ${brl(totalCents)}`,
    })
    if (r.ok) {
      setCart([])
      close()
    }
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Lançar itens"
      wide
      footer={
        cleanCart.length === 0 ? (
          <span className="muted small center">Toque nos produtos para montar o pedido</span>
        ) : (
          <>
            <div className="cart-head">
              <span className="bold">
                Pedido · {totalQty} {totalQty === 1 ? 'item' : 'itens'}
              </span>
              <button type="button" className="link-btn" onClick={() => setCart([])}>
                Limpar
              </button>
            </div>
            <ul className="cart-list">
              {cleanCart.map((l) => (
                <li key={l.key} className="cart-line">
                  <span className="grow">
                    <span className="bold ellipsis">{l.name}</span>
                    <span className="muted small ellipsis">
                      {brl(l.price * l.qty)}
                      {whoLabel(l.people) && ` · ${whoLabel(l.people)}`}
                    </span>
                  </span>
                  <Stepper value={l.qty} min={0} onChange={(q) => setQty(l.key, q)} />
                </li>
              ))}
            </ul>
            <Button block onClick={launch} loading={pending}>
              Lançar {totalQty} {totalQty === 1 ? 'item' : 'itens'} · {brl(totalCents)}
            </Button>
          </>
        )
      }
    >
      <PeoplePicker people={d.people} value={validSelected} onChange={setSelected} />

      {products.isLoading ? (
        <Loading />
      ) : (
        <>
          <input type="search" placeholder="Buscar produto" value={search} onChange={(e) => setSearch(e.target.value)} />
          {categories.length > 1 && (
            <div className="cat-tabs">
              <Chip active={!cat} onClick={() => setCat(null)}>
                Todos
              </Chip>
              {categories.map((c) => (
                <Chip key={c} active={cat === c} onClick={() => setCat(c)}>
                  {c}
                </Chip>
              ))}
            </div>
          )}
          <div className="product-grid">
            {shown.map((p) => {
              const low = p.track_stock && p.stock_qty <= p.stock_min
              const inCart = qtyByProduct.get(p.id) ?? 0
              return (
                <button
                  key={p.id}
                  className="product-btn"
                  aria-pressed={inCart > 0}
                  aria-label={`${p.name}, ${brl(p.price_cents)}${inCart ? `, ${inCart} no pedido` : ''}`}
                  disabled={!p.available}
                  onClick={() => add(p)}
                >
                  {inCart > 0 && <span className="cart-badge">{inCart}</span>}
                  <span className="name">{p.name}</span>
                  <span className="muted small">{brl(p.price_cents)}</span>
                  {!p.available ? (
                    <span className="badge">Indisponível</span>
                  ) : low ? (
                    <span className={`badge ${p.stock_qty <= 0 ? 'badge-danger' : 'badge-warn'}`}>Estoque: {p.stock_qty}</span>
                  ) : null}
                </button>
              )
            })}
          </div>
          {shown.length === 0 && <p className="muted center">Nenhum produto encontrado.</p>}
        </>
      )}
    </Sheet>
  )
}
