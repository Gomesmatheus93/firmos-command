import { test, expect, beforeAll } from 'vitest'
import { createDb, rpc, uuid, type Db } from './harness'

let db: Db
let L: Awaited<ReturnType<Db['createEstablishment']>>
let esp: string

beforeAll(async () => {
  db = await createDb()
  L = await db.createEstablishment('cozinha')
  esp = await L.product('Espetinho', 1000)
})

const batch = (n = 1) => Array.from({ length: n }, () => ({ product_id: esp, quantity: 1, request_id: uuid() }))

test('cada lote vira um pedido numerado no dia, começando em "esperando"', async () => {
  const t1 = await rpc(db, L.staff, 'open_tab', 'Mesa 1', [])
  const t2 = await rpc(db, L.staff, 'open_tab', 'Mesa 2', [])
  await rpc(db, L.staff, 'add_items', t1, JSON.stringify(batch(2)))
  await rpc(db, L.staff, 'add_items', t2, JSON.stringify(batch(1)))
  const orders = await db.as(L.staff, 'select number, status, tab_id from orders order by number')
  expect(orders).toEqual([
    { number: 1, status: 'waiting', tab_id: t1 },
    { number: 2, status: 'waiting', tab_id: t2 },
  ])
  const [{ n }] = await db.sql('select count(*)::int n from order_items where tab_id = $1 and order_id is not null', [t1])
  expect(n).toBe(2)
})

test('reenvio do mesmo lote não cria pedido duplicado', async () => {
  const t = await rpc(db, L.staff, 'open_tab', 'Mesa 3', [])
  const items = batch(1)
  await rpc(db, L.staff, 'add_items', t, JSON.stringify(items))
  await rpc(db, L.staff, 'add_items', t, JSON.stringify(items))
  const [{ n }] = await db.sql('select count(*)::int n from orders where tab_id = $1', [t])
  expect(n).toBe(1)
})

test('status muda (qualquer membro) e é isolado por loja', async () => {
  const [o] = await db.as(L.staff, 'select id from orders order by number limit 1')
  await rpc(db, L.staff, 'set_order_status', o.id, 'preparing')
  await rpc(db, L.staff, 'set_order_status', o.id, 'ready')
  const [r] = await db.sql('select status, status_changed_by from orders where id = $1', [o.id])
  expect(r).toEqual({ status: 'ready', status_changed_by: L.staff })
  await expect(rpc(db, L.staff, 'set_order_status', o.id, 'voando')).rejects.toThrow(/Status inválido/)
  const O = await db.createEstablishment('cozinha-outra')
  await expect(rpc(db, O.staff, 'set_order_status', o.id, 'delivered')).rejects.toThrow(/não encontrado/)
  expect(await db.as(O.staff, 'select * from orders')).toHaveLength(0)
  await expect(db.as(L.staff, `update orders set status = 'delivered'`)).rejects.toThrow(/permission denied/)
})
