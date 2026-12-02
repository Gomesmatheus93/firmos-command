// Edge Function: gestão de equipe (somente administradores).
// Ações: create | deactivate | reactivate | set_password
// A chave secreta (SUPABASE_SERVICE_ROLE_KEY) existe apenas aqui, no servidor.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const BAN_FOREVER = '876000h' // ~100 anos

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'Método não permitido.' })

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const authHeader = req.headers.get('Authorization') ?? ''

  // Quem está chamando?
  const asCaller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } })
  const { data: userData, error: userErr } = await asCaller.auth.getUser()
  if (userErr || !userData.user) return json(401, { error: 'Sessão inválida. Entre novamente.' })

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
  const { data: me } = await admin
    .from('profiles')
    .select('user_id, establishment_id, role, active')
    .eq('user_id', userData.user.id)
    .maybeSingle()
  if (!me || !me.active || me.role !== 'admin') {
    return json(403, { error: 'Apenas o administrador pode gerenciar a equipe.' })
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json(400, { error: 'Requisição inválida.' })
  }
  const action = String(body.action ?? '')

  // Garante que o alvo é da mesma loja e não é o próprio adm
  async function target(userId: unknown) {
    if (typeof userId !== 'string') return null
    const { data } = await admin
      .from('profiles')
      .select('user_id, establishment_id, role')
      .eq('user_id', userId)
      .eq('establishment_id', me!.establishment_id)
      .maybeSingle()
    return data
  }

  if (action === 'create') {
    const email = String(body.email ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')
    const name = String(body.name ?? '').trim()
    const role = body.role === 'admin' ? 'admin' : 'staff'
    const canCash = body.can_manage_cash === true
    if (!/^\S+@\S+\.\S+$/.test(email)) return json(400, { error: 'E-mail inválido.' })
    if (password.length < 8) return json(400, { error: 'A senha precisa ter pelo menos 8 caracteres.' })
    if (!name) return json(400, { error: 'Informe o nome.' })

    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name },
    })
    if (error || !created.user) {
      const msg = /already|registered|exists/i.test(error?.message ?? '')
        ? 'Já existe um usuário com este e-mail.'
        : 'Não foi possível criar o usuário.'
      return json(400, { error: msg })
    }
    const { error: pErr } = await admin.from('profiles').insert({
      user_id: created.user.id,
      establishment_id: me.establishment_id,
      name,
      email,
      role,
      can_manage_cash: role === 'admin' ? true : canCash,
    })
    if (pErr) {
      await admin.auth.admin.deleteUser(created.user.id)
      return json(500, { error: 'Não foi possível criar o perfil do usuário.' })
    }
    return json(200, { user_id: created.user.id })
  }

  if (action === 'deactivate' || action === 'reactivate') {
    const t = await target(body.user_id)
    if (!t) return json(404, { error: 'Usuário não encontrado.' })
    if (t.user_id === me.user_id) return json(400, { error: 'Você não pode desativar a si mesmo.' })
    const active = action === 'reactivate'
    const { error } = await admin.auth.admin.updateUserById(t.user_id, {
      ban_duration: active ? 'none' : BAN_FOREVER,
    })
    if (error) return json(500, { error: 'Não foi possível atualizar o acesso.' })
    await admin.from('profiles').update({ active }).eq('user_id', t.user_id)
    return json(200, { ok: true })
  }

  if (action === 'set_password') {
    const t = await target(body.user_id)
    if (!t) return json(404, { error: 'Usuário não encontrado.' })
    const password = String(body.password ?? '')
    if (password.length < 8) return json(400, { error: 'A senha precisa ter pelo menos 8 caracteres.' })
    const { error } = await admin.auth.admin.updateUserById(t.user_id, { password })
    if (error) return json(500, { error: 'Não foi possível alterar a senha.' })
    return json(200, { ok: true })
  }

  return json(400, { error: 'Ação desconhecida.' })
})
