export interface TemplateProduct {
  name: string
  category: string
  price_cents: number
  track_stock?: boolean
}

export interface BusinessType {
  id: string
  label: string
  hint: string
  color: string
  products: TemplateProduct[]
}

const bebidas: TemplateProduct[] = [
  { name: 'Refrigerante lata', category: 'Bebidas', price_cents: 600, track_stock: true },
  { name: 'Água mineral', category: 'Bebidas', price_cents: 400, track_stock: true },
  { name: 'Suco natural', category: 'Bebidas', price_cents: 900 },
]
const cervejas: TemplateProduct[] = [
  { name: 'Cerveja 600ml', category: 'Cervejas', price_cents: 1400, track_stock: true },
  { name: 'Cerveja long neck', category: 'Cervejas', price_cents: 1000, track_stock: true },
  { name: 'Chopp 300ml', category: 'Cervejas', price_cents: 900 },
]

/** Tipos de comércio e cardápio sugerido (preços de exemplo, editáveis). */
export const BUSINESS_TYPES: BusinessType[] = [
  {
    id: 'espetinho',
    label: 'Espetinho',
    hint: 'Espetos, porções e bebidas',
    color: '#c2410c',
    products: [
      { name: 'Espetinho de carne', category: 'Espetinhos', price_cents: 1000, track_stock: true },
      { name: 'Espetinho de frango', category: 'Espetinhos', price_cents: 900, track_stock: true },
      { name: 'Espetinho de queijo coalho', category: 'Espetinhos', price_cents: 900, track_stock: true },
      { name: 'Linguiça', category: 'Espetinhos', price_cents: 900, track_stock: true },
      { name: 'Coração', category: 'Espetinhos', price_cents: 900, track_stock: true },
      { name: 'Farofa', category: 'Acompanhamentos', price_cents: 500 },
      { name: 'Vinagrete', category: 'Acompanhamentos', price_cents: 400 },
      ...cervejas,
      ...bebidas,
    ],
  },
  {
    id: 'churrascaria',
    label: 'Churrascaria',
    hint: 'Carnes, rodízio, guarnições',
    color: '#9a3412',
    products: [
      { name: 'Picanha (porção)', category: 'Carnes', price_cents: 8990, track_stock: true },
      { name: 'Fraldinha (porção)', category: 'Carnes', price_cents: 6990, track_stock: true },
      { name: 'Costela (porção)', category: 'Carnes', price_cents: 6490, track_stock: true },
      { name: 'Linguiça toscana (porção)', category: 'Carnes', price_cents: 3990, track_stock: true },
      { name: 'Arroz', category: 'Guarnições', price_cents: 1200 },
      { name: 'Feijão tropeiro', category: 'Guarnições', price_cents: 1800 },
      { name: 'Mandioca frita', category: 'Guarnições', price_cents: 2200 },
      { name: 'Vinagrete', category: 'Guarnições', price_cents: 800 },
      ...cervejas,
      ...bebidas,
    ],
  },
  {
    id: 'bar',
    label: 'Bar / Boteco',
    hint: 'Cervejas, drinks e petiscos',
    color: '#b45309',
    products: [
      ...cervejas,
      { name: 'Caipirinha', category: 'Drinks', price_cents: 1800 },
      { name: 'Gin tônica', category: 'Drinks', price_cents: 2400 },
      { name: 'Dose de cachaça', category: 'Drinks', price_cents: 800 },
      { name: 'Batata frita', category: 'Petiscos', price_cents: 2800 },
      { name: 'Calabresa acebolada', category: 'Petiscos', price_cents: 3200 },
      { name: 'Frango a passarinho', category: 'Petiscos', price_cents: 3800 },
      ...bebidas,
    ],
  },
  {
    id: 'restaurante',
    label: 'Restaurante',
    hint: 'Pratos, executivos, sobremesas',
    color: '#15803d',
    products: [
      { name: 'Prato executivo', category: 'Pratos', price_cents: 2900 },
      { name: 'Filé à parmegiana', category: 'Pratos', price_cents: 4900 },
      { name: 'Frango grelhado', category: 'Pratos', price_cents: 3400 },
      { name: 'Salada da casa', category: 'Entradas', price_cents: 2200 },
      { name: 'Pudim', category: 'Sobremesas', price_cents: 1200 },
      ...bebidas,
      { name: 'Cerveja long neck', category: 'Bebidas', price_cents: 1000, track_stock: true },
    ],
  },
  {
    id: 'lanchonete',
    label: 'Lanchonete / Hamburgueria',
    hint: 'Lanches, combos, porções',
    color: '#dc2626',
    products: [
      { name: 'X-Burguer', category: 'Lanches', price_cents: 2200 },
      { name: 'X-Bacon', category: 'Lanches', price_cents: 2600 },
      { name: 'X-Tudo', category: 'Lanches', price_cents: 3200 },
      { name: 'Misto quente', category: 'Lanches', price_cents: 1200 },
      { name: 'Batata frita', category: 'Porções', price_cents: 1800 },
      { name: 'Milk-shake', category: 'Bebidas', price_cents: 1600 },
      ...bebidas,
    ],
  },
  {
    id: 'pizzaria',
    label: 'Pizzaria',
    hint: 'Pizzas, bordas e bebidas',
    color: '#b91c1c',
    products: [
      { name: 'Pizza mussarela', category: 'Pizzas', price_cents: 5500 },
      { name: 'Pizza calabresa', category: 'Pizzas', price_cents: 5800 },
      { name: 'Pizza portuguesa', category: 'Pizzas', price_cents: 6200 },
      { name: 'Pizza frango com catupiry', category: 'Pizzas', price_cents: 6200 },
      { name: 'Borda recheada', category: 'Adicionais', price_cents: 1200 },
      { name: 'Refrigerante 2L', category: 'Bebidas', price_cents: 1400, track_stock: true },
      ...bebidas,
    ],
  },
  {
    id: 'outro',
    label: 'Outro',
    hint: 'Monto meu cardápio do zero',
    color: '#334155',
    products: [],
  },
]

export const businessType = (id: string | null | undefined) => BUSINESS_TYPES.find((b) => b.id === id)

/** "Churrasco Nobre!" → "churrasco-nobre" */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
}
