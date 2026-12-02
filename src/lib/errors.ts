/** Converte qualquer erro em uma mensagem clara em português. */
export function friendlyError(err: unknown): string {
  const e = err as { message?: string; code?: string; status?: number; name?: string } | null
  const msg = e?.message ?? (typeof err === 'string' ? err : '')

  if (!navigator.onLine) return 'Sem conexão com a internet. Verifique o sinal e tente de novo.'
  if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(msg)) {
    return 'Não foi possível falar com o servidor. Verifique a internet e tente de novo.'
  }
  if (/JWT expired|invalid JWT|refresh token/i.test(msg) || e?.status === 401) {
    return 'Sua sessão expirou. Entre novamente.'
  }
  if (/Invalid login credentials/i.test(msg)) return 'Usuário/e-mail ou senha incorretos.'
  if (/already registered|already been registered|user_already_exists/i.test(msg)) return 'Este e-mail já tem conta. Use "Entrar".'
  if (/email logins are disabled|email provider.*disabled/i.test(msg)) {
    return 'O login por e-mail está desativado no servidor (Supabase: Authentication > Sign In / Providers > Email > Enable Email provider).'
  }
  if (/signups? not allowed|signups? are disabled|signup.*disabled/i.test(msg)) return 'O cadastro de novas contas está desativado no servidor.'
  if (/Password should be at least|weak.?password/i.test(msg)) return 'Senha fraca: use pelo menos 8 caracteres, misturando letras e números.'
  if (/rate limit|too many requests/i.test(msg) || e?.status === 429) return 'Muitas tentativas seguidas. Aguarde um minuto e tente de novo.'
  if (/valid email|invalid.*email/i.test(msg)) return 'E-mail inválido.'
  if (/User is banned|banned/i.test(msg)) return 'Este usuário está desativado. Fale com o administrador.'
  if (/Email not confirmed/i.test(msg)) return 'E-mail ainda não confirmado.'
  if (e?.code === '42501' && !/[À-ú]/.test(msg)) return 'Você não tem permissão para fazer isso.'
  if (e?.code === '23505') return 'Registro duplicado.'
  // Mensagens das funções do banco já vêm em português
  if (msg) return msg
  return 'Algo deu errado. Tente de novo.'
}
