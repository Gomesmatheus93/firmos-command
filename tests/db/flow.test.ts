import { describe, test, expect, beforeAll } from 'vitest'
import { createDb, rpc, type Db } from './harness'

let db: Db
let L: Awaited<ReturnType<Db['createEstablishment']>>

beforeAll(async () => {
  db = await createDb()
  L = await db.createEstablishment('espetinho')
})

const n = (v: unknown) => Number(v)

describe('caixa', () => {
  test('pagamento exige caixa aberto; um caixa aberto por vez', async () => {
    const p = await L.product('Item', 500)
    const tab = await rpc(db, L.staff, 'open_tab', 'Sem caixa', [])
    await rpc(db, L.staff, 'add_item', tab, p, 1, null, null)
    await expect(rpc(db, L.staff, 'add_payment', tab, 'pix', 500, null, null, null)).rejects.toThrow(/caixa está fechado/)
    await rpc(db, L.admin, 'open_cash', 0)
    await expect(rpc(db, L.admin, 'open_cash', 0)).rejects.toThrow(/Já existe um caixa aberto/)
    await rpc(db, L.staff, 'add_payment', tab, 'pix', 500, null, null, null)
    await rpc(db, L.staff, 'close_tab', tab)
    await rpc(db, L.admin, 'close_cash', 0, null)
  })

  test('estorno só enquanto o caixa do pagamento estiver aberto', async () => {
    const p = await L.product('Item2', 500)
    await rpc(db, L.admin, 'open_cash', 0)
    const tab = await rpc(db, L.staff, 'open_tab', 'Estorno', [])
    await rpc(db, L.staff, 'add_item', tab, p, 2, null, null)
    const pay = await rpc(db, L.staff, 'add_payment', tab, 'card', 500, null, null, null)
    await rpc(db, L.admin, 'close_cash', 0, null)
    await expect(rpc(db, L.admin, 'reverse_payment', pay, 'teste')).rejects.toThrow(/caixa deste pagamento já foi fechado/)
    await rpc(db, L.admin, 'open_cash', 0)
    await expect(rpc(db, L.admin, 'reverse_payment', pay, 'teste')).rejects.toThrow(/já foi fechado/)
  })

  test('sangria não pode passar do dinheiro esperado', async () => {
    await expect(rpc(db, L.admin, 'cash_movement', 'withdrawal', 1, 'x')).rejects.toThrow(/Sangria maior/)
    const [s] = await db.sql(`select id from cash_sessions where establishment_id = $1 and status = 'open'`, [L.est])
    await rpc(db, L.admin, 'close_cash', 0, null)
    expect(s).toBeTruthy()
  })
})

describe('cenário "pronto quando"', () => {
  test('mesa com 3 pessoas, itens individuais e compartilhados, formas diferentes, fecha comanda e caixa batendo', async () => {
    const esp = await L.product('Espetinho de carne', 1200, true)
    const cer = await L.product('Cerveja 600ml', 1490, true)
    const far = await L.product('Farofa', 500)
    await rpc(db, L.admin, 'stock_adjust', esp, 'in', 50, 'compra')
    await rpc(db, L.admin, 'stock_adjust', cer, 'in', 24, 'compra')

    // Caixa com R$ 100,00 de troco
    await rpc(db, L.admin, 'open_cash', 10000)

    const tab = await rpc(db, L.staff, 'open_tab', 'Mesa 7', ['Ana', 'Bruno', 'Carla'])
    const ppl = await db.as(L.staff, 'select id, name from tab_people where tab_id = $1 order by position', [tab])
    const [ana, bruno, carla] = ppl.map((p: any) => p.id)

    await rpc(db, L.staff, 'add_item', tab, esp, 2, [ana], null)            // 2400 Ana
    await rpc(db, L.staff, 'add_item', tab, esp, 1, [bruno], null)          // 1200 Bruno
    await rpc(db, L.staff, 'add_item', tab, cer, 2, [ana, bruno], null)     // 2980 → 1490/1490
    await rpc(db, L.staff, 'add_item', tab, far, 1, null, null)             // 500 mesa toda → 167/167/166
    const errado = await rpc(db, L.staff, 'add_item', tab, cer, 1, [carla], null)
    await rpc(db, L.staff, 'cancel_item', errado, 'lançado errado')
    await rpc(db, L.staff, 'add_item', tab, esp, 1, [carla], null)          // 1200 Carla

    const split = await db.as(L.staff, 'select * from tab_split($1)', [tab])
    const net = Object.fromEntries(split.map((r: any) => [r.person_name, n(r.net_cents)]))
    expect(net.Ana + net.Bruno + net.Carla).toBe(2400 + 1200 + 2980 + 500 + 1200)
    expect(net).toEqual({ Ana: 2400 + 1490 + 167, Bruno: 1200 + 1490 + 167, Carla: 1200 + 166 })

    // Ana paga em Pix, Bruno em dinheiro com troco, Carla no cartão em duas vezes
    await rpc(db, L.staff, 'add_payment', tab, 'pix', net.Ana, ana, null, null)
    const pb = await rpc(db, L.staff, 'add_payment', tab, 'cash', net.Bruno, bruno, 5000, null)
    const [pay] = await db.sql('select change_cents from payments where id = $1', [pb])
    expect(pay.change_cents).toBe(5000 - net.Bruno)
    await rpc(db, L.staff, 'add_payment', tab, 'card', 1000, carla, null, null)
    await expect(rpc(db, L.staff, 'close_tab', tab)).rejects.toThrow(/saldo/)
    await rpc(db, L.staff, 'add_payment', tab, 'card', net.Carla - 1000, carla, null, null)
    await rpc(db, L.staff, 'close_tab', tab)

    const [bal] = await db.as(L.staff, 'select * from tab_balances where tab_id = $1', [tab])
    expect(bal.status).toBe('closed')
    expect(n(bal.balance_cents)).toBe(0)

    // Estoque baixou (cancelado devolvido)
    const stock = await db.sql('select name, stock_qty from products where id = any($1) order by name', [[esp, cer]])
    expect(stock.map((s: any) => s.stock_qty)).toEqual([22, 46]) // cerveja 24-2 ; espetinho 50-4

    // Sangria e suprimento
    await rpc(db, L.admin, 'cash_movement', 'withdrawal', 2000, 'depósito')
    await rpc(db, L.admin, 'cash_movement', 'supply', 300, 'moedas')

    const [sess] = await db.sql(`select id from cash_sessions where establishment_id = $1 and status = 'open'`, [L.est])
    const [sum] = await db.as(L.staff, 'select * from cash_session_summary($1)', [sess.id])
    const expected = 10000 + net.Bruno - 2000 + 300
    expect(n(sum.expected_cents)).toBe(expected)
    expect(n(sum.pix_cents)).toBe(net.Ana)
    expect(n(sum.card_cents)).toBe(net.Carla)
    expect(n(sum.cash_cents)).toBe(net.Bruno)

    const [closed] = await db.as(L.admin, 'select * from close_cash($1, $2)', [expected, 'ok'])
    expect(closed).toMatchObject({ status: 'closed', expected_cents: expected, counted_cents: expected, difference_cents: 0 })

    // Resumo do dia
    const summary = await rpc(db, L.admin, 'day_summary', null)
    expect(n(summary.by_method.pix)).toBeGreaterThanOrEqual(net.Ana)
    expect(summary.cancellations.some((c: any) => c.reason === 'lançado errado' && c.tab_label === 'Mesa 7')).toBe(true)
    expect(summary.top_products[0].product_name).toBe('Espetinho de carne')
    expect(summary.top_products.length).toBeLessThanOrEqual(5)
  })
})

describe('resumo do dia', () => {
  test('o dia comercial vira às 6h (fuso da loja)', async () => {
    const day = async (iso: string) => (await db.sql(`select business_day($1::timestamptz, $2) d`, [iso, L.est]))[0].d
    const fmt = (d: any) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d))
    // 05:59 em São Paulo (08:59 UTC) ainda é o dia anterior
    expect(fmt(await day('2026-11-30T08:59:00Z'))).toBe('2026-11-29')
    expect(fmt(await day('2026-11-30T09:00:00Z'))).toBe('2026-11-30')
    expect(fmt(await day('2026-12-01T02:30:00Z'))).toBe('2026-11-30') // 23:30 do dia 30
  })

  test('venda às 3h entra no dia anterior', async () => {
    const p = await L.product('Madrugada', 1000)
    const tab = await rpc(db, L.staff, 'open_tab', 'Madrugada', [])
    const item = await rpc(db, L.staff, 'add_item', tab, p, 1, null, null)
    await db.sql(`update order_items set created_at = '2026-11-30T06:00:00Z' where id = $1`, [item]) // 03:00 SP
    const s29 = await rpc(db, L.admin, 'day_summary', '2026-11-29')
    const s30 = await rpc(db, L.admin, 'day_summary', '2026-11-30')
    expect(n(s29.sold_cents)).toBe(1000)
    expect(s30.top_products.find((t: any) => t.product_name === 'Madrugada')).toBeUndefined()
  })
})
