import { test, expect, beforeAll } from 'vitest'
import { createDb, rpc, type Db } from './harness'

let db: Db
let L: Awaited<ReturnType<Db['createEstablishment']>>

beforeAll(async () => {
  db = await createDb()
  L = await db.createEstablishment('churrasco')
})

const techEmail = (slug: string, code: string) => `${slug}.${code}@equipe.firmus.test`

test('adm vincula conta provisória: vira funcionário com validade', async () => {
  const u = await db.createUser(techEmail('churrasco', 'ab12c'))
  const exp = await rpc(db, L.admin, 'claim_provisional_staff', u, 'Garçom João', 'ab12c', 7)
  expect(new Date(exp).getTime()).toBeGreaterThan(Date.now() + 6 * 86400000)
  const [p] = await db.sql('select role, can_manage_cash, provisional, login_code, establishment_id from profiles where user_id = $1', [u])
  expect(p).toEqual({ role: 'staff', can_manage_cash: false, provisional: true, login_code: 'ab12c', establishment_id: L.est })
  // Funciona como funcionário
  const tab = await rpc(db, u, 'open_tab', '01', [])
  expect(tab).toBeTruthy()
  await expect(rpc(db, u, 'open_cash', 0)).rejects.toThrow(/caixa/)
  await expect(rpc(db, u, 'create_my_establishment', 'X', 'xx-yy', 'bar', 'X')).rejects.toThrow(/conta de equipe/)
})

test('acesso expirado ou encerrado perde tudo, no banco', async () => {
  const u = await db.createUser(techEmail('churrasco', 'exp01'))
  await rpc(db, L.admin, 'claim_provisional_staff', u, 'Temp', 'exp01', 1)
  await db.sql(`update profiles set expires_at = now() - interval '1 minute' where user_id = $1`, [u])
  expect(await db.as(u, 'select * from tabs')).toHaveLength(0)
  await expect(rpc(db, u, 'open_tab', '02', [])).rejects.toThrow(/expirou/)
  // Renovar devolve o acesso
  await rpc(db, L.admin, 'extend_provisional_staff', u, 3)
  expect(await rpc(db, u, 'open_tab', '02', [])).toBeTruthy()
  // Encerrar corta
  await rpc(db, L.admin, 'end_provisional_staff', u)
  await expect(rpc(db, u, 'open_tab', '03', [])).rejects.toThrow(/desativado|expirou/)
})

test('só vincula a conta certa: e-mail da própria loja, sem perfil, recém-criada', async () => {
  const outsider = await db.createUser('qualquer@pessoa.com')
  await expect(rpc(db, L.admin, 'claim_provisional_staff', outsider, 'X', 'abcd', 7)).rejects.toThrow(/inválida/)
  const O = await db.createEstablishment('outra')
  const u = await db.createUser(techEmail('churrasco', 'zz99'))
  await expect(rpc(db, O.admin, 'claim_provisional_staff', u, 'X', 'zz99', 7)).rejects.toThrow(/inválida/)
  await expect(rpc(db, L.staff, 'claim_provisional_staff', u, 'X', 'zz99', 7)).rejects.toThrow(/administrador/)
  const old = await db.createUser(techEmail('churrasco', 'old1'))
  await db.sql(`update auth.users set created_at = now() - interval '1 hour' where id = $1`, [old])
  await expect(rpc(db, L.admin, 'claim_provisional_staff', old, 'X', 'old1', 7)).rejects.toThrow(/Gere outra/)
  const ok = await db.createUser(techEmail('churrasco', 'ok12'))
  await rpc(db, L.admin, 'claim_provisional_staff', ok, 'Ok', 'ok12', 7)
  await expect(rpc(db, L.admin, 'claim_provisional_staff', ok, 'Ok', 'ok12', 7)).rejects.toThrow(/já está vinculada/)
})
