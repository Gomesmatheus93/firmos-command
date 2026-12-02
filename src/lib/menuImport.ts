import { parseBRL } from './money'

export interface ImportItem {
  name: string
  category: string
  price_cents: number
  track_stock: boolean
  stock_qty: number
}

export interface ImportResult {
  items: ImportItem[]
  errors: { line: number; text: string; message: string }[]
}

const HEADER = /\b(nome|produto|item)\b.*\b(pre[cç]o|valor)\b/i
const PRICE_TAIL = /^(.*?)[\s\-–—:|.]*\s(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*$/i

/**
 * Lê um cardápio colado de planilha (Excel/Google Sheets), CSV ou texto livre.
 *
 * Formatos aceitos por linha:
 *  - colunas separadas por TAB ou ";": Nome ; Categoria ; Preço ; Estoque(opcional)
 *    ou Nome ; Preço (sem categoria)
 *  - texto: "Picanha - 45,90", "Picanha R$ 45,90", "Picanha 45.90"
 *  - linha sem preço (ex.: "Bebidas" ou "# Bebidas:") vira a categoria das linhas seguintes
 */
export function parseMenu(text: string): ImportResult {
  const items: ImportItem[] = []
  const errors: ImportResult['errors'] = []
  let currentCategory = 'Geral'

  const lines = text.replace(/\r/g, '').split('\n')
  lines.forEach((raw, idx) => {
    const line = raw.trim()
    const n = idx + 1
    if (!line) return
    if (HEADER.test(line)) return

    const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : null
    if (sep) {
      const cols = line.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, '$1'))
      while (cols.length && cols[cols.length - 1] === '') cols.pop()
      if (cols.length === 1) {
        currentCategory = cleanCategory(cols[0])
        return
      }
      let name = cols[0]
      let category = currentCategory
      let priceText: string
      let stockText = ''
      if (cols.length === 2) {
        priceText = cols[1]
      } else {
        category = cols[1] || currentCategory
        priceText = cols[2]
        stockText = cols[3] ?? ''
      }
      const price = parseBRL(priceText)
      if (!name) return void errors.push({ line: n, text: raw, message: 'Nome vazio' })
      if (price === null) return void errors.push({ line: n, text: raw, message: `Preço inválido: "${priceText}"` })
      let stock = 0
      let track = false
      if (stockText) {
        if (!/^\d+$/.test(stockText)) return void errors.push({ line: n, text: raw, message: `Estoque inválido: "${stockText}"` })
        stock = parseInt(stockText, 10)
        track = true
      }
      items.push(item(name, category, price, track, stock))
      return
    }

    const m = line.match(PRICE_TAIL)
    if (m && m[1].trim()) {
      const price = parseBRL(m[2])
      const name = m[1].trim().replace(/[\s\-–—:|.]+$/, '')
      if (price !== null && name) {
        items.push(item(name, currentCategory, price, false, 0))
        return
      }
    }
    // Sem preço: trata como título de categoria (curto e sem dígitos de preço)
    if (line.length <= 40 && !/\d+[.,]\d{2}\s*$/.test(line)) {
      currentCategory = cleanCategory(line)
      return
    }
    errors.push({ line: n, text: raw, message: 'Não encontrei o preço nesta linha' })
  })

  return { items, errors }
}

function cleanCategory(s: string) {
  return s.replace(/^[#*\-–—\s]+/, '').replace(/[:\s]+$/, '').slice(0, 40) || 'Geral'
}

function item(name: string, category: string, price: number, track: boolean, stock: number): ImportItem {
  return { name: name.slice(0, 80), category: category.slice(0, 40) || 'Geral', price_cents: price, track_stock: track, stock_qty: stock }
}
