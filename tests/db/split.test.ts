import { describe, test, expect, beforeAll } from 'vitest'
import { createDb, rpc, uuid, type Db } from './harness'

type Row = { person_id: string | null; person_name: string; gross: number; disc: number; net: number; paid: number; bal: number }

let db: Db
let L: Awaited<ReturnType<Db['createEstablishment']>>

async function split(tab: string): Promise<Row[]> {
  const rows = await db.as(L.staff, 'select * from tab_split($1)', [tab])
  return rows.map((r: any) => ({
    person_id: r.person_id, person_name: r.person_name,
    gross: Number(r.gross_cents), disc: Number(r.discount_cents), net: Number(r.net_cents),
    paid: Number(r.paid_cents), bal: Number(r.balance_cents),
  }))
}
async function totals(tab: string) {
  const [r] = await db.as(L.staff, 'select * from tab_totals($1)', [tab])
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Number(v)])) as Record<string, number>
}
async function people(tab: string) {
  const r = await db.as<{ id: string }>(L.staff, 'select id from tab_people where tab_id = $1 and not removed order by position', [tab])
  return r.map((x) => x.id)
}
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

beforeAll(async () => {
  db = await createDb()
  L = await createEstablishment()
  await rpc(db, L.admin, 'open_cash', 0)
})
async function createEstablishment() {
  return db.createEstablishment('split')
}

describe('divisão da conta (centavos exatos)', () => {
  test('R$ 1,00 dividido por 3 → 34 + 33 + 33, sem perder centavo', async () => {
    const p = await L.product('Bala', 100)
    const tab = await rpc(db, L.staff, 'open_tab', 'T1', ['A', 'B', 'C'])
    await rpc(db, L.staff, 'add_item', tab, p, 1, null, null)
    const s = await split(tab)
    expect(s.map((r) => r.gross).sort()).toEqual([33, 33, 34])
    expect(sum(s.map((r) => r.gross))).toBe(100)
  })

  test('itens individuais e compartilhados entre subconjuntos', async () => {
    const esp = await L.product('Espetinho', 1000)
    const cer = await L.product('Cerveja', 1250)
    const tab = await rpc(db, L.staff, 'open_tab', 'T2', ['Ana', 'Bia', 'Caio'])
    const [a, b, c] = await people(tab)
    await rpc(db, L.staff, 'add_item', tab, esp, 2, [a], null)      // Ana 2000
    await rpc(db, L.staff, 'add_item', tab, cer, 1, [a, b], null)   // Ana/Bia 625 cada
    await rpc(db, L.staff, 'add_item', tab, esp, 1, null, null)     // mesa toda 1000/3
    const s = await split(tab)
    const by = Object.fromEntries(s.map((r) => [r.person_id, r.gross]))
    // Ana: 2000 + 625 + 333.33 ; Bia: 625 + 333.33 ; Caio: 333.33 ; total 4250
    expect(sum(s.map((r) => r.gross))).toBe(4250)
    expect(by[a]).toBeGreaterThanOrEqual(2958); expect(by[a]).toBeLessThanOrEqual(2959)
    expect(by[b]).toBeGreaterThanOrEqual(958); expect(by[b]).toBeLessThanOrEqual(959)
    expect(by[c]).toBeGreaterThanOrEqual(333); expect(by[c]).toBeLessThanOrEqual(334)
  })

  test('frações de vários itens somam antes de arredondar (3 × R$1/3 = R$1 exato)', async () => {
    const p = await L.product('Petisco', 100)
    const tab = await rpc(db, L.staff, 'open_tab', 'T3', ['A', 'B', 'C'])
    for (let i = 0; i < 3; i++) await rpc(db, L.staff, 'add_item', tab, p, 1, null, null)
    const s = await split(tab)
    expect(s.map((r) => r.gross)).toEqual([100, 100, 100])
  })

  test('desconto rateado proporcionalmente, sem perder centavo', async () => {
    const p1 = await L.product('Picanha', 3000)
    const p2 = await L.product('Refri', 700)
    const tab = await rpc(db, L.staff, 'open_tab', 'T4', ['A', 'B', 'C'])
    const [a, b, c] = await people(tab)
    await rpc(db, L.staff, 'add_item', tab, p1, 1, [a], null)
    await rpc(db, L.staff, 'add_item', tab, p2, 1, [b], null)
    await rpc(db, L.staff, 'add_item', tab, p2, 1, [c], null)
    // total 4400, desconto 1001
    await rpc(db, L.admin, 'set_discount', tab, 1001)
    const s = await split(tab)
    expect(sum(s.map((r) => r.disc))).toBe(1001)
    expect(sum(s.map((r) => r.net))).toBe(4400 - 1001)
    const by = Object.fromEntries(s.map((r) => [r.person_id, r.disc]))
    // proporções exatas: 682.5, 159.25, 159.25
    expect([682, 683]).toContain(by[a])
    expect([159, 160]).toContain(by[b])
    expect([159, 160]).toContain(by[c])
    const t = await totals(tab)
    expect(t.net_cents).toBe(3399)
  })

  test('"mesa toda" divide entre as pessoas atuais (incluindo quem entrou depois)', async () => {
    const p = await L.product('Porção', 900)
    const tab = await rpc(db, L.staff, 'open_tab', 'T5', ['A', 'B'])
    await rpc(db, L.staff, 'add_item', tab, p, 1, null, null)
    expect((await split(tab)).map((r) => r.gross)).toEqual([450, 450])
    await rpc(db, L.staff, 'add_person', tab, 'C')
    expect((await split(tab)).map((r) => r.gross)).toEqual([300, 300, 300])
  })

  test('comanda sem pessoas: tudo no grupo "Mesa"', async () => {
    const p = await L.product('Água', 400)
    const tab = await rpc(db, L.staff, 'open_tab', 'T6', [])
    await rpc(db, L.staff, 'add_item', tab, p, 3, null, null)
    await rpc(db, L.staff, 'add_payment', tab, 'pix', 500, null, null, null)
    const s = await split(tab)
    expect(s).toHaveLength(1)
    expect(s[0]).toMatchObject({ person_id: null, person_name: 'Mesa', gross: 1200, paid: 500, bal: 700 })
  })

  test('pagamento parcial por pessoa e pagamento geral; fecha só com saldo zero', async () => {
    const p = await L.product('Combo', 1000)
    const tab = await rpc(db, L.staff, 'open_tab', 'T7', ['A', 'B', 'C'])
    const [a, b] = await people(tab)
    await rpc(db, L.staff, 'add_item', tab, p, 1, null, null) // 334/333/333
    await rpc(db, L.staff, 'add_payment', tab, 'pix', 100, a, null, null)
    let s = await split(tab)
    expect(s[0]).toMatchObject({ paid: 100, bal: 234 })
    await expect(rpc(db, L.staff, 'add_payment', tab, 'pix', 400, b, null, null)).rejects.toThrow(/parte desta pessoa/)
    await expect(rpc(db, L.staff, 'close_tab', tab)).rejects.toThrow(/saldo/)
    await expect(rpc(db, L.staff, 'add_payment', tab, 'card', 901, null, null, null)).rejects.toThrow(/maior que o saldo/)
    await rpc(db, L.staff, 'add_payment', tab, 'card', 900, null, null, null)
    expect((await totals(tab)).balance_cents).toBe(0)
    await rpc(db, L.staff, 'close_tab', tab)
    await expect(rpc(db, L.staff, 'add_item', tab, p, 1, null, null)).rejects.toThrow(/fechada/)
  })

  test('cancelamento: motivo obrigatório, registra autor, devolve estoque, não apaga', async () => {
    const p = await L.product('Linguiça', 800, true)
    await rpc(db, L.admin, 'stock_adjust', p, 'in', 10, 'compra')
    const tab = await rpc(db, L.staff, 'open_tab', 'T8', ['A'])
    const item = await rpc(db, L.staff, 'add_item', tab, p, 3, null, null)
    let [prod] = await db.sql('select stock_qty from products where id = $1', [p])
    expect(prod.stock_qty).toBe(7)
    await expect(rpc(db, L.staff, 'cancel_item', item, '')).rejects.toThrow(/motivo/)
    await rpc(db, L.staff, 'cancel_item', item, 'cliente desistiu')
    ;[prod] = await db.sql('select stock_qty from products where id = $1', [p])
    expect(prod.stock_qty).toBe(10)
    const [it] = await db.sql('select * from order_items where id = $1', [item])
    expect(it).toMatchObject({ status: 'canceled', cancel_reason: 'cliente desistiu', canceled_by: L.staff })
    expect(it.canceled_at).toBeTruthy()
    expect((await split(tab))[0].gross).toBe(0)
    await expect(rpc(db, L.staff, 'cancel_item', item, 'de novo')).rejects.toThrow(/já foi cancelado/)
    const mv = await db.sql(`select kind, delta from stock_movements where order_item_id = $1 order by created_at, kind desc`, [item])
    expect(mv.map((m: any) => [m.kind, m.delta]).sort()).toEqual([['cancel', 3], ['sale', -3]])
  })

  test('cancelar item já pago exige estorno antes', async () => {
    const p = await L.product('Suco', 600)
    const tab = await rpc(db, L.staff, 'open_tab', 'T9', [])
    const item = await rpc(db, L.staff, 'add_item', tab, p, 1, null, null)
    await rpc(db, L.staff, 'add_payment', tab, 'cash', 600, null, 1000, null)
    await expect(rpc(db, L.staff, 'cancel_item', item, 'errado')).rejects.toThrow(/Estorne/)
  })

  test('corrigir quem consumiu muda a divisão', async () => {
    const p = await L.product('Caipirinha', 1500)
    const tab = await rpc(db, L.staff, 'open_tab', 'T10', ['A', 'B'])
    const [a, b] = await people(tab)
    const item = await rpc(db, L.staff, 'add_item', tab, p, 1, [a], null)
    expect((await split(tab)).map((r) => r.gross)).toEqual([1500, 0])
    await rpc(db, L.staff, 'set_item_consumers', item, [b])
    expect((await split(tab)).map((r) => r.gross)).toEqual([0, 1500])
    await rpc(db, L.staff, 'set_item_consumers', item, null)
    expect((await split(tab)).map((r) => r.gross)).toEqual([750, 750])
  })

  test('toque duplo: mesmo request id lança só uma vez', async () => {
    const p = await L.product('Pastel', 700)
    const tab = await rpc(db, L.staff, 'open_tab', 'T11', [])
    const rid = uuid()
    const i1 = await rpc(db, L.staff, 'add_item', tab, p, 1, null, rid)
    const i2 = await rpc(db, L.staff, 'add_item', tab, p, 1, null, rid)
    expect(i1).toBe(i2)
    const pid = uuid()
    await rpc(db, L.staff, 'add_payment', tab, 'pix', 300, null, null, pid)
    await rpc(db, L.staff, 'add_payment', tab, 'pix', 300, null, null, pid)
    expect((await totals(tab))).toMatchObject({ gross_cents: 700, paid_cents: 300 })
  })

  test('propriedade: divisões aleatórias nunca perdem nem criam centavos', async () => {
    let seed = 42
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n }
    const prods = [await L.product('R1', 333), await L.product('R2', 1001), await L.product('R3', 7)]
    const prices = [333, 1001, 7]
    for (let round = 0; round < 6; round++) {
      const n = 2 + rnd(6)
      const tab = await rpc(db, L.staff, 'open_tab', `R${round}`, Array.from({ length: n }, (_, i) => `P${i}`))
      const ids = await people(tab)
      const exact = new Map(ids.map((id) => [id, 0]))
      let total = 0
      for (let k = 0; k < 8; k++) {
        const pi = rnd(3); const q = 1 + rnd(3)
        const whole = rnd(3) === 0
        const who = whole ? ids : ids.filter(() => rnd(2) === 0)
        const chosen = who.length ? who : [ids[0]]
        await rpc(db, L.staff, 'add_item', tab, prods[pi], q, whole ? null : chosen, null)
        const t = prices[pi] * q; total += t
        for (const id of whole ? ids : chosen) exact.set(id, exact.get(id)! + t / (whole ? ids.length : chosen.length))
      }
      const disc = rnd(total)
      await rpc(db, L.admin, 'set_discount', tab, disc)
      const s = await split(tab)
      expect(sum(s.map((r) => r.gross))).toBe(total)
      expect(sum(s.map((r) => r.disc))).toBe(disc)
      for (const r of s) {
        expect(Math.abs(r.gross - exact.get(r.person_id!)!)).toBeLessThan(1)
        expect(Math.abs(r.disc - (disc * r.gross) / total)).toBeLessThan(1)
      }
    }
  })
})
