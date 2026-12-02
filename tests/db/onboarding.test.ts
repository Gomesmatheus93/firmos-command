import { describe, test, expect, beforeAll } from 'vitest'
import { createDb, rpc, type Db } from './harness'

let db: Db

beforeAll(async () => {
  db = await createDb()
})

describe('cadastro próprio e onboarding', () => {
  test('conta nova cria a própria loja e vira admin', async () => {
    const u = await db.createUser('dono@churrasco.test')
    expect(await rpc(db, u, 'slug_available', 'churrasco-nobre')).toBe(true)
    const est = await rpc(db, u, 'create_my_establishment', 'Churrasco Nobre', 'Churrasco-Nobre', 'churrascaria', 'Marcos', '#9A3412')
    const [e] = await db.as(u, 'select * from establishments')
    expect(e).toMatchObject({ id: est, slug: 'churrasco-nobre', name: 'Churrasco Nobre', business_type: 'churrascaria', onboarding_done: false, primary_color: '#9a3412' })
    const [p] = await db.as(u, 'select * from profiles')
    expect(p).toMatchObject({ user_id: u, role: 'admin', can_manage_cash: true, email: 'dono@churrasco.test', name: 'Marcos' })
    expect(await rpc(db, u, 'slug_available', 'churrasco-nobre')).toBe(false)

    // Já é admin: as funções de adm funcionam
    await rpc(db, u, 'update_brand', 'Churrasco Nobre', '#7c2d12', `${est}/logo.png`)
    await rpc(db, u, 'finish_onboarding')
    const [e2] = await db.sql('select onboarding_done, primary_color from establishments where id = $1', [est])
    expect(e2).toEqual({ onboarding_done: true, primary_color: '#7c2d12' })
  })

  test('uma conta só pode criar uma loja', async () => {
    const u = await db.createUser('dois@x.test')
    await rpc(db, u, 'create_my_establishment', 'Loja 1', 'loja-um', 'bar', 'Ana')
    await expect(rpc(db, u, 'create_my_establishment', 'Loja 2', 'loja-dois', 'bar', 'Ana')).rejects.toThrow(/já está vinculada/)
  })

  test('endereço repetido ou inválido é recusado com mensagem clara', async () => {
    const u = await db.createUser('tres@x.test')
    await expect(rpc(db, u, 'create_my_establishment', 'X', 'loja-um', 'bar', 'B')).rejects.toThrow(/já está em uso/)
    await expect(rpc(db, u, 'create_my_establishment', 'X', 'a b', 'bar', 'B')).rejects.toThrow(/Endereço inválido/)
    await expect(rpc(db, u, 'create_my_establishment', 'X', 'ok-slug', 'bar', 'B', 'vermelho')).rejects.toThrow(/Cor inválida/)
    // Nada foi criado nas tentativas que falharam
    expect(await db.as(u, 'select * from profiles')).toHaveLength(0)
  })

  test('funcionário de outra loja não cria loja nova; anônimo não acessa', async () => {
    const L = await db.createEstablishment('existente')
    await expect(rpc(db, L.staff, 'create_my_establishment', 'Y', 'outra-y', 'bar', 'C')).rejects.toThrow(/já está vinculada/)
    await expect(db.as(null, `select public.create_my_establishment('Z','zzz','bar','Z')`)).rejects.toThrow(/permission denied/)
    // Loja criada pelo SQL Editor também passa pelo onboarding no primeiro acesso do adm
    const [e] = await db.sql('select onboarding_done from establishments where id = $1', [L.est])
    expect(e.onboarding_done).toBe(false)
  })

  test('importação do cardápio em lote, com estoque inicial', async () => {
    const u = await db.createUser('import@x.test')
    await rpc(db, u, 'create_my_establishment', 'Imp', 'imp-loja', 'bar', 'D')
    const n = await rpc(db, u, 'import_products', JSON.stringify([
      { name: 'Picanha', category: 'Carnes', price_cents: 4590, track_stock: true, stock_qty: 20 },
      { name: 'Coca 350', category: 'Bebidas', price_cents: 600 },
      { name: 'Farofa', price_cents: 500 },
    ]))
    expect(n).toBe(3)
    const prods = await db.as(u, 'select name, category, price_cents, track_stock, stock_qty from products order by name')
    expect(prods).toEqual([
      { name: 'Coca 350', category: 'Bebidas', price_cents: 600, track_stock: false, stock_qty: 0 },
      { name: 'Farofa', category: 'Geral', price_cents: 500, track_stock: false, stock_qty: 0 },
      { name: 'Picanha', category: 'Carnes', price_cents: 4590, track_stock: true, stock_qty: 20 },
    ])
    const mv = await db.as(u, 'select kind, delta, reason from stock_movements')
    expect(mv).toEqual([{ kind: 'in', delta: 20, reason: 'Estoque inicial' }])
  })

  test('importação é tudo ou nada e só para adm', async () => {
    const u = await db.createUser('imp2@x.test')
    await rpc(db, u, 'create_my_establishment', 'Imp2', 'imp-dois', 'bar', 'E')
    await expect(rpc(db, u, 'import_products', JSON.stringify([
      { name: 'Bom', price_cents: 100 },
      { name: '', price_cents: 100 },
    ]))).rejects.toThrow(/Produto 2: nome inválido/)
    expect(await db.as(u, 'select * from products')).toHaveLength(0)
    await expect(rpc(db, u, 'import_products', JSON.stringify([{ name: 'X', price_cents: -1 }]))).rejects.toThrow(/preço inválido/)

    const L = await db.createEstablishment('imp-staff')
    await expect(rpc(db, L.staff, 'import_products', JSON.stringify([{ name: 'X', price_cents: 1 }]))).rejects.toThrow(/administrador/)
    await expect(rpc(db, L.staff, 'finish_onboarding')).rejects.toThrow(/administrador/)
  })
})

describe('passo do onboarding', () => {
  test('fica salvo e é limitado a 1..3; só adm altera', async () => {
    const u = await db.createUser('passo@x.test')
    await rpc(db, u, 'create_my_establishment', 'Passo', 'passo-loja', 'bar', 'F')
    const step = async () => (await db.as(u, 'select onboarding_step from establishments'))[0].onboarding_step
    expect(await step()).toBe(1)
    await rpc(db, u, 'set_onboarding_step', 2)
    expect(await step()).toBe(2)
    await rpc(db, u, 'set_onboarding_step', 99)
    expect(await step()).toBe(3)
    const L = await db.createEstablishment('passo-staff')
    await expect(rpc(db, L.staff, 'set_onboarding_step', 2)).rejects.toThrow(/administrador/)
  })
})

describe('quantidade de comandas', () => {
  test('padrão 50; adm altera dentro de 1..500; funcionário não', async () => {
    const L = await db.createEstablishment('qtd-comandas')
    const count = async () => (await db.as(L.admin, 'select tab_count from establishments'))[0].tab_count
    expect(await count()).toBe(50)
    await rpc(db, L.admin, 'set_tab_count', 80)
    expect(await count()).toBe(80)
    await expect(rpc(db, L.admin, 'set_tab_count', 0)).rejects.toThrow(/entre 1 e 500/)
    await expect(rpc(db, L.staff, 'set_tab_count', 10)).rejects.toThrow(/administrador/)
  })
})
