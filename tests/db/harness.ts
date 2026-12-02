// Banco de teste: Postgres real (PGlite/WASM) com um esquema "auth" mínimo que
// imita o que o Supabase fornece (auth.users, auth.uid(), papéis anon/authenticated).
// A migração aplicada é a mesma usada no Supabase.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const MIGRATIONS_DIR = join(__dirname, '..', '..', 'supabase', 'migrations')

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text unique, created_at timestamptz not null default now());
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public to anon, authenticated;
`

export type Db = Awaited<ReturnType<typeof createDb>>

export async function createDb() {
  const pg = await PGlite.create()
  await pg.exec(SUPABASE_STUB)
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql') && !f.includes('storage'))
    .sort()
  for (const f of files) await pg.exec(readFileSync(join(MIGRATIONS_DIR, f), 'utf8'))

  /** Executa como superusuário (equivale ao SQL Editor / service role). */
  async function sql<T = any>(query: string, params: unknown[] = []): Promise<T[]> {
    const r = await pg.query<T>(query, params)
    return r.rows
  }

  /** Executa como um usuário logado (papel authenticated + JWT sub), sujeito a RLS. */
  async function as<T = any>(userId: string | null, query: string, params: unknown[] = []): Promise<T[]> {
    return pg.transaction(async (tx) => {
      await tx.exec(userId ? 'set local role authenticated' : 'set local role anon')
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? ''])
      const r = await tx.query<T>(query, params)
      return r.rows
    })
  }

  async function createUser(email: string) {
    const id = randomUUID()
    await sql('insert into auth.users (id, email) values ($1, $2)', [id, email])
    return id
  }

  /** Cria um estabelecimento com um admin, um funcionário e alguns produtos. */
  async function createEstablishment(slug: string) {
    const admin = await createUser(`admin@${slug}.test`)
    const staff = await createUser(`staff@${slug}.test`)
    const [{ id: est }] = await sql<{ id: string }>(
      `select private.create_establishment($1, $2, $3, 'Dono') as id`,
      [slug, `Loja ${slug}`, `admin@${slug}.test`],
    )
    await sql(
      `insert into public.profiles (user_id, establishment_id, name, email, role) values ($1, $2, 'Func', $3, 'staff')`,
      [staff, est, `staff@${slug}.test`],
    )
    const product = async (name: string, price: number, track = false) => {
      const [{ id }] = await as<{ id: string }>(
        admin,
        `select public.save_product(null, $1, 'Geral', $2, true, $3, 2) as id`,
        [name, price, track],
      )
      return id
    }
    return { est, admin, staff, product }
  }

  return { pg, sql, as, createUser, createEstablishment }
}

/** Atalho: chama uma função RPC e devolve o primeiro valor da primeira linha. */
export async function rpc<T = any>(db: Db, user: string | null, fn: string, ...args: unknown[]): Promise<T> {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ')
  const rows = await db.as(user, `select public.${fn}(${ph}) as v`, args)
  return rows[0]?.v as T
}

export const uuid = () => randomUUID()
