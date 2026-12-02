// Dinheiro sempre em centavos inteiros. Nada de float em cálculo.

const fmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** 1250 → "R$ 12,50" */
export function brl(cents: number | bigint | string | null | undefined): string {
  const n = Number(cents ?? 0)
  // Intl usa espaço não separável; normaliza para espaço comum
  return fmt.format(n / 100).replace(/ /g, ' ')
}

/** 1250 → "12,50" (sem símbolo) */
export function centsToInput(cents: number): string {
  const neg = cents < 0
  const abs = Math.abs(Math.trunc(cents))
  const int = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const dec = (abs % 100).toString().padStart(2, '0')
  return `${neg ? '-' : ''}${int},${dec}`
}

/**
 * Entrada estilo "máquina de cartão": só dígitos, preenchendo da direita.
 * "1", "12", "125", "1250" → 1, 12, 125, 1250 centavos.
 */
export function digitsToCents(text: string, max = 99_999_999): number {
  const digits = text.replace(/\D/g, '').replace(/^0+/, '')
  if (!digits) return 0
  const n = parseInt(digits.slice(0, 10), 10)
  return Math.min(n, max)
}

/**
 * Converte texto livre em centavos: "12,50", "12.50", "1.234,56", "12" → centavos.
 * Retorna null se inválido.
 */
export function parseBRL(text: string): number | null {
  let s = text.trim().replace(/^R\$\s*/i, '').replace(/\s/g, '')
  if (!s) return null
  if (!/^\d[\d.,]*$/.test(s)) return null
  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  let intPart: string
  let decPart = ''
  if (lastComma >= 0) {
    intPart = s.slice(0, lastComma).replace(/\./g, '')
    decPart = s.slice(lastComma + 1)
  } else if (lastDot >= 0 && s.length - lastDot - 1 <= 2 && s.indexOf('.') === lastDot) {
    intPart = s.slice(0, lastDot)
    decPart = s.slice(lastDot + 1)
  } else {
    intPart = s.replace(/\./g, '')
  }
  if (!/^\d*$/.test(intPart) || !/^\d{0,2}$/.test(decPart)) return null
  return parseInt(intPart || '0', 10) * 100 + parseInt((decPart + '00').slice(0, 2), 10)
}

/** Troco em dinheiro. */
export function change(receivedCents: number, amountCents: number): number {
  return Math.max(0, receivedCents - amountCents)
}

/** Sugestões de notas para o valor recebido em dinheiro. */
export function cashSuggestions(amountCents: number): number[] {
  const notes = [500, 1000, 2000, 5000, 10000, 20000]
  const out = new Set<number>([amountCents])
  for (const n of notes) {
    const v = Math.ceil(amountCents / n) * n
    if (v > amountCents) out.add(v)
    if (out.size >= 4) break
  }
  return [...out].sort((a, b) => a - b)
}
