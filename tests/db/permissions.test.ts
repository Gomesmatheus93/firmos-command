import { describe, test, expect, beforeAll } from 'vitest'
import { createDb, rpc, type Db } from './harness'

let db: Db
let A: Awaited<ReturnType<Db['createEstablishment']>>
let B: Awaited<ReturnType<Db['createEstablishment']>>
let tabA: string
let prodA: string

beforeAll(async () => {
  db = await createDb()
  A = await db.createEstablishment('loja-a')
  B = await db.createEstablishment('loja-b')
  prodA = await A.product('Espetinho A', 1000)
  await B.product('Espetinho B', 900)
  tabA = await rpc(db, A.staff, 'open_tab', 'Mesa A', ['X'])
  await rpc(db, A.staff, 'add_item', tabA, prodA, 1, null, null)
})

describe('isolamento entre estabelecimentos (RLS)', () => {
  test('cada um só enxerga os próprios dados', async () => {
    const tables = ['products', 'tabs', 'tab_people', 'order_items', 'order_item_consumers', 'profiles',
      'payments', 'cash_sessions', 'cash_movements', 'stock_movements']
    for (const t of tables) {
      const all = await db.sql<{ n: number }>(`select count(*)::int n from ${t} where establishment_id = $1`, [A.est])
      const seen = await db.as(B.admin, `select establishment_id from ${t}`)
      expect(seen.every((r: any) => r.establishment_id === B.est), t).toBe(true)
      if (['products', 'tabs', 'profiles'].includes(t)) expect(all[0].n, t).toBeGreaterThan(0)
    }
    const ests = await db.as(B.admin, 'select id from establishments')
    expect(ests).toEqual([{ id: B.est }])
    expect(await db.as(B.admin, 'select * from tabs where id = $1', [tabA])).toHaveLength(0)
    expect(await db.as(B.admin, 'select * from tab_balances where tab_id = $1', [tabA])).toHaveLength(0)
    expect(await db.as(B.admin, 'select * from tab_split($1)', [tabA])).toHaveLength(0)
  })

  test('não consegue escrever em comanda/produto de outra loja', async () => {
    await expect(rpc(db, B.admin, 'add_item', tabA, prodA, 1, null, null)).rejects.toThrow(/não encontrada/)
    await expect(rpc(db, B.admin, 'close_tab', tabA)).rejects.toThrow(/não encontrada/)
    await expect(rpc(db, B.admin, 'save_product', prodA, 'hack', 'x', 1, true, false, 0)).rejects.toThrow(/não encontrado/)
    await expect(rpc(db, B.admin, 'stock_adjust', prodA, 'in', 5, 'x')).rejects.toThrow(/não encontrado/)
    const [{ price_cents }] = await db.sql('select price_cents from products where id = $1', [prodA])
    expect(price_cents).toBe(1000)
  })

  test('escrita direta nas tabelas é negada (só via funções)', async () => {
    await expect(db.as(A.admin, `update products set price_cents = 1 where id = $1`, [prodA])).rejects.toThrow(/permission denied/)
    await expect(db.as(A.admin, `insert into tabs (establishment_id, label) values ($1, 'x')`, [A.est])).rejects.toThrow(/permission denied/)
    await expect(db.as(A.admin, `delete from order_items`)).rejects.toThrow(/permission denied/)
    await expect(db.as(A.admin, `update profiles set role = 'admin'`)).rejects.toThrow(/permission denied/)
  })

  test('anônimo só acessa a marca pública', async () => {
    const [brand] = await db.as(null, `select * from public_brand('loja-a')`)
    expect(brand).toEqual({ name: 'Loja loja-a', primary_color: '#c2410c', logo_path: null })
    await expect(db.as(null, 'select * from tabs')).rejects.toThrow(/permission denied/)
    await expect(db.as(null, `select public.open_tab('x', '{}')`)).rejects.toThrow(/permission denied/)
    await expect(db.as(A.staff, `select private.create_establishment('z','z','staff@loja-a.test','z')`)).rejects.toThrow(/permission denied/)
  })
})

describe('funcionário sem acesso de administrador', () => {
  test('ações de adm são negadas pelo banco', async () => {
    const s = A.staff
    await expect(rpc(db, s, 'set_discount', tabA, 100)).rejects.toThrow(/administrador/)
    await expect(rpc(db, s, 'save_product', null, 'Novo', 'x', 100, true, false, 0)).rejects.toThrow(/administrador/)
    await expect(rpc(db, s, 'archive_product', prodA)).rejects.toThrow(/administrador/)
    await expect(rpc(db, s, 'stock_adjust', prodA, 'in', 1, 'x')).rejects.toThrow(/administrador/)
    await expect(rpc(db, s, 'update_brand', 'X', '#000000', null)).rejects.toThrow(/administrador/)
    await expect(rpc(db, s, 'set_staff_cash_permission', s, true)).rejects.toThrow(/administrador/)
    await expect(rpc(db, s, 'day_summary', null)).rejects.toThrow(/administrador/)
    await expect(rpc(db, s, 'reopen_tab', tabA)).rejects.toThrow(/administrador/)
  })

  test('caixa: negado até o adm liberar', async () => {
    await expect(rpc(db, A.staff, 'open_cash', 1000)).rejects.toThrow(/caixa/)
    await rpc(db, A.admin, 'set_staff_cash_permission', A.staff, true)
    const sid = await rpc(db, A.staff, 'open_cash', 1000)
    expect(sid).toBeTruthy()
    await rpc(db, A.staff, 'cash_movement', 'supply', 500, 'moedas')
    await rpc(db, A.admin, 'set_staff_cash_permission', A.staff, false)
    await expect(rpc(db, A.staff, 'cash_movement', 'withdrawal', 100, 'x')).rejects.toThrow(/permissão/)
    await expect(rpc(db, A.staff, 'close_cash', 1500)).rejects.toThrow(/permissão/)
  })

  test('estorno só pelo adm', async () => {
    const pay = await rpc(db, A.staff, 'add_payment', tabA, 'pix', 100, null, null, null)
    await expect(rpc(db, A.staff, 'reverse_payment', pay, 'erro')).rejects.toThrow(/administrador/)
    await rpc(db, A.admin, 'reverse_payment', pay, 'erro de valor')
  })

  test('usuário desativado perde todo acesso', async () => {
    const u = await db.createUser('ex@loja-a.test')
    await db.sql(`insert into profiles (user_id, establishment_id, name, role, active) values ($1, $2, 'Ex', 'staff', false)`, [u, A.est])
    expect(await db.as(u, 'select * from tabs')).toHaveLength(0)
    await expect(rpc(db, u, 'open_tab', 'Y', [])).rejects.toThrow(/desativado/)
  })

  test('usuário autenticado sem perfil não vê nada', async () => {
    const u = await db.createUser('solto@x.test')
    expect(await db.as(u, 'select * from products')).toHaveLength(0)
    await expect(rpc(db, u, 'open_tab', 'Y', [])).rejects.toThrow(/Sessão inválida/)
  })
})
