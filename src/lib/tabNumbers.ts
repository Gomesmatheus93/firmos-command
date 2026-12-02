/** "07", "7", "Mesa 7", "comanda 07" → 7. Outros nomes → null. */
export function tabNumber(label: string): number | null {
  const m = label.trim().match(/^(?:mesa|comanda|cmd|n[ºo°.]?)?\s*0*(\d{1,3})$/i)
  if (!m) return null
  const n = parseInt(m[1], 10)
  return n > 0 ? n : null
}

/** 7 → "07" */
export const tabLabel = (n: number) => String(n).padStart(2, '0')
