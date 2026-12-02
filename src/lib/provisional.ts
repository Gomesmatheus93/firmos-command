import { isolatedClient, rpc } from './supabase'

/** E-mail técnico da conta de equipe (nunca recebe mensagens). */
export const TEAM_DOMAIN = 'equipe.firmus.test'
export const techEmail = (slug: string, code: string) => `${slug}.${code.toLowerCase()}@${TEAM_DOMAIN}`

/** Converte o que o funcionário digita (usuário curto) no e-mail técnico. */
export function loginIdentifier(input: string, slug: string): string {
  const v = input.trim()
  if (v.includes('@') || !slug) return v
  return techEmail(slug, v)
}

// Sem letras/números que se confundem (0/o, 1/l/i)
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'

function randomInt(max: number) {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return a[0] % max
}

export function generateCode(len = 5) {
  return Array.from({ length: len }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
}

export function generatePin(len = 6) {
  return Array.from({ length: len }, () => String(randomInt(10))).join('')
}

export interface ProvisionalAccess {
  name: string
  code: string
  pin: string
  expiresAt: string
}

/** Cria a conta (cadastro público, cliente isolado) e vincula à loja como funcionário. */
export async function createProvisionalAccess(slug: string, name: string, days: number): Promise<ProvisionalAccess> {
  const code = generateCode()
  const pin = generatePin()
  const client = isolatedClient()
  const { data, error } = await client.auth.signUp({ email: techEmail(slug, code), password: pin, options: { data: { name, provisional: true } } })
  if (error) throw error
  if (!data.user) throw new Error('Não foi possível criar o acesso. Tente de novo.')
  if (data.user.identities && data.user.identities.length === 0) throw new Error('Código repetido. Tente de novo.')
  await client.auth.signOut().catch(() => undefined)
  const expiresAt = await rpc<string>('claim_provisional_staff', { p_user_id: data.user.id, p_name: name, p_code: code, p_days: days })
  return { name, code, pin, expiresAt }
}
