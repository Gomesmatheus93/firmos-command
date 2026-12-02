import { useState } from 'react'
import { useProducts } from '../lib/queries'
import { useAuthed } from '../lib/session'
import { rpc } from '../lib/supabase'
import { useAction } from '../lib/useAction'
import { brl } from '../lib/money'
import type { Product } from '../lib/types'
import { Button, Empty, ErrorBox, Loading, MoneyInput, PageHeader, Sheet } from '../ui/components'

export function MenuPage() {
  const { isAdmin } = useAuthed()
  const products = useProducts()
  const [editing, setEditing] = useState<Product | 'new' | null>(null)
  const [search, setSearch] = useState('')

  const list = (products.data ?? []).filter((p) => !search || p.name.toLowerCase().includes(search.toLowerCase()))
  const byCat = new Map<string, Product[]>()
  for (const p of list) byCat.set(p.category, [...(byCat.get(p.category) ?? []), p])

  return (
    <>
      <PageHeader title="Cardápio" sub={isAdmin ? 'Toque em um produto para editar' : 'Somente consulta'} />
      <div className="page">
        <input
          type="search"
          placeholder="Buscar produto"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ minHeight: 44, padding: '8px 12px', borderRadius: 10, border: '1px solid var(--line)', fontSize: 16 }}
        />
        {products.isLoading ? (
          <Loading />
        ) : products.error ? (
          <ErrorBox error={products.error} onRetry={() => products.refetch()} />
        ) : list.length === 0 ? (
          <Empty>Nenhum produto.</Empty>
        ) : (
          [...byCat.entries()].map(([cat, items]) => (
            <div key={cat} className="stack-sm">
              <div className="section-title">{cat}</div>
              <div className="list">
                {items.map((p) => (
                  <button key={p.id} className="list-item" disabled={!isAdmin} style={{ opacity: 1 }} onClick={() => setEditing(p)}>
                    <span className="grow">
                      <span className={`bold ${p.available ? '' : 'muted'}`}>{p.name}</span>
                      <br />
                      <span className="muted small">
                        {!p.available && 'Indisponível · '}
                        {p.track_stock ? `Estoque: ${p.stock_qty}` : 'Sem controle de estoque'}
                      </span>
                    </span>
                    {p.track_stock && p.stock_qty <= p.stock_min && (
                      <span className={`badge ${p.stock_qty <= 0 ? 'badge-danger' : 'badge-warn'}`}>Baixo</span>
                    )}
                    <span className="money bold">{brl(p.price_cents)}</span>
                  </button>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
      {isAdmin && (
        <div className="fab-bar">
          <Button onClick={() => setEditing('new')}>+ Novo produto</Button>
        </div>
      )}
      {isAdmin && (
        <ProductSheet
          product={editing === 'new' ? null : editing}
          open={editing !== null}
          onClose={() => setEditing(null)}
          categories={[...new Set((products.data ?? []).map((p) => p.category))]}
        />
      )}
    </>
  )
}

function ProductSheet({ product, open, onClose, categories }: { product: Product | null; open: boolean; onClose: () => void; categories: string[] }) {
  const { run, pending } = useAction()
  const [form, setForm] = useState(() => init(product))
  const [key, setKey] = useState<string | null>(null)
  const currentKey = open ? product?.id ?? 'new' : null
  if (currentKey !== key) {
    setKey(currentKey)
    setForm(init(product))
  }

  function init(p: Product | null) {
    return {
      name: p?.name ?? '',
      category: p?.category ?? categories[0] ?? 'Geral',
      price: p?.price_cents ?? 0,
      available: p?.available ?? true,
      track: p?.track_stock ?? false,
      min: p?.stock_min ?? 0,
    }
  }

  async function save() {
    const r = await run(
      () =>
        rpc('save_product', {
          p_id: product?.id ?? null,
          p_name: form.name.trim(),
          p_category: form.category.trim(),
          p_price_cents: form.price,
          p_available: form.available,
          p_track_stock: form.track,
          p_stock_min: form.min,
        }),
      { success: 'Produto salvo' },
    )
    if (r.ok) onClose()
  }

  async function archive() {
    if (!product || !confirm(`Remover "${product.name}" do cardápio? O histórico de vendas é mantido.`)) return
    const r = await run(() => rpc('archive_product', { p_id: product.id }), { success: 'Produto removido do cardápio' })
    if (r.ok) onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={product ? 'Editar produto' : 'Novo produto'}
      footer={
        <>
          <Button block onClick={save} loading={pending} disabled={!form.name.trim()}>
            Salvar
          </Button>
          {product && (
            <Button variant="ghost" block onClick={archive}>
              Remover do cardápio
            </Button>
          )}
        </>
      }
    >
      <label className="field">
        <span className="field-label">Nome</span>
        <input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </label>
      <label className="field">
        <span className="field-label">Categoria</span>
        <input list="cats" value={form.category} maxLength={40} onChange={(e) => setForm({ ...form, category: e.target.value })} />
        <datalist id="cats">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </label>
      <MoneyInput value={form.price} onChange={(v) => setForm({ ...form, price: v })} label="Preço" />
      <label className="check">
        <input type="checkbox" checked={form.available} onChange={(e) => setForm({ ...form, available: e.target.checked })} />
        Disponível para venda
      </label>
      <label className="check">
        <input type="checkbox" checked={form.track} onChange={(e) => setForm({ ...form, track: e.target.checked })} />
        Controlar estoque
      </label>
      {form.track && (
        <label className="field">
          <span className="field-label">Estoque mínimo (alerta)</span>
          <input type="number" inputMode="numeric" min={0} value={form.min} onChange={(e) => setForm({ ...form, min: Math.max(0, parseInt(e.target.value || '0', 10)) })} />
        </label>
      )}
      {form.track && product && <p className="muted small">Estoque atual: {product.stock_qty}. Entradas e saídas ficam na tela Estoque.</p>}
      {product && <p className="muted small">Mudar o preço não altera itens já lançados.</p>}
    </Sheet>
  )
}
