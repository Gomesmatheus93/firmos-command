import { test, expect, beforeAll } from 'vitest'
import { createDb, rpc, uuid, type Db } from './harness'

let db: Db
let L: Awaited<ReturnType<Db['createEstablishment']>>

beforeAll(async () => {
  db = await createDb()
  L = await db.createEstablishment('lote')
})

test('lança vários itens de uma vez, com pessoas diferentes por linha', async () => {
  const esp = await L.product('Espetinho', 1000, true)
  const cer = await L.product('Cerveja', 1400)
  const tab = await rpc(db, L.staff, 'open_tab', 'Mesa 1', ['Ana', 'Bia'])
  const [a, b] = (await db.as(L.staff, 'select id from tab_people where tab_id = $1 order by position', [tab])).map((r: any) => r.id)
  const items = [
    { product_id: esp, quantity: 2, person_ids: [a], request_id: uuid() },
    { product_id: cer, quantity: 1, person_ids: [a, b], request_id: uuid() },
    { product_id: esp, quantity: 1, person_ids: null, request_id: uuid() },
  ]
  expect(await rpc(db, L.staff, 'add_items', tab, JSON.stringify(items))).toBe(3)
  const split = await db.as(L.staff, 'select person_name, gross_cents from tab_split($1)', [tab])
  expect(split.map((r: any) => [r.person_name, Number(r.gross_cents)])).toEqual([['Ana', 2000 + 700 + 500], ['Bia', 700 + 500]])
  const [{ stock_qty }] = await db.sql('select stock_qty from products where id = $1', [esp])
  expect(stock_qty).toBe(-3)

  // Reenvio do mesmo lote (toque duplo) não duplica
  await rpc(db, L.staff, 'add_items', tab, JSON.stringify(items))
  const [{ n }] = await db.sql('select count(*)::int n from order_items where tab_id = $1', [tab])
  expect(n).toBe(3)
})

test('tudo ou nada: um item inválido cancela o lote inteiro', async () => {
  const ok = await L.product('Ok', 500, true)
  const off = await L.product('Indisponível', 500)
  await rpc(db, L.admin, 'save_product', off, 'Indisponível', 'Geral', 500, false, false, 0)
  const tab = await rpc(db, L.staff, 'open_tab', 'Mesa 2', [])
  await expect(rpc(db, L.staff, 'add_items', tab, JSON.stringify([
    { product_id: ok, quantity: 3, request_id: uuid() },
    { product_id: off, quantity: 1, request_id: uuid() },
  ]))).rejects.toThrow(/indisponível/)
  const [{ n }] = await db.sql('select count(*)::int n from order_items where tab_id = $1', [tab])
  expect(n).toBe(0)
  const [{ stock_qty }] = await db.sql('select stock_qty from products where id = $1', [ok])
  expect(stock_qty).toBe(0)
})

test('lote vazio e comanda de outra loja são recusados', async () => {
  const tab = await rpc(db, L.staff, 'open_tab', 'Mesa 3', [])
  await expect(rpc(db, L.staff, 'add_items', tab, '[]')).rejects.toThrow(/Nenhum item/)
  const O = await db.createEstablishment('lote-outra')
  await expect(rpc(db, O.staff, 'add_items', tab, JSON.stringify([{ product_id: uuid(), quantity: 1 }]))).rejects.toThrow(/não encontrada/)
})
