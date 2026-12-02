export const DEFAULT_BRAND = { name: 'Firmus Comand', color: '#c2410c' }

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
}

/** Luminância relativa (WCAG) */
function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Texto legível sobre a cor da marca. */
export function onColor(hex: string): string {
  return luminance(hex) > 0.45 ? '#111111' : '#ffffff'
}

export function applyBrand(name: string, color: string) {
  const valid = /^#[0-9a-fA-F]{6}$/.test(color) ? color : DEFAULT_BRAND.color
  const root = document.documentElement
  root.style.setProperty('--brand', valid)
  root.style.setProperty('--on-brand', onColor(valid))
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', valid)
  document.title = name || DEFAULT_BRAND.name
}
