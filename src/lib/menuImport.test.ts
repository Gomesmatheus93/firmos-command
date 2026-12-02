import { describe, test, expect } from 'vitest'
import { parseMenu } from './menuImport'
import { slugify } from './businessTypes'

describe('parseMenu', () => {
  test('colado do Excel/Sheets (TAB), com cabeçalho e estoque', () => {
    const r = parseMenu('Nome\tCategoria\tPreço\tEstoque\nPicanha\tCarnes\t89,90\t20\nCoca lata\tBebidas\t6\t\n')
    expect(r.errors).toEqual([])
    expect(r.items).toEqual([
      { name: 'Picanha', category: 'Carnes', price_cents: 8990, track_stock: true, stock_qty: 20 },
      { name: 'Coca lata', category: 'Bebidas', price_cents: 600, track_stock: false, stock_qty: 0 },
    ])
  })

  test('CSV com ponto e vírgula e aspas', () => {
    const r = parseMenu('"Espetinho de carne";"Espetinhos";"10,00"\nFarofa;5')
    expect(r.items.map((i) => [i.name, i.category, i.price_cents])).toEqual([
      ['Espetinho de carne', 'Espetinhos', 1000],
      ['Farofa', 'Geral', 500],
    ])
  })

  test('texto livre com títulos de categoria', () => {
    const r = parseMenu(`# Carnes
Picanha - R$ 89,90
Fraldinha 69.90

Bebidas:
Cerveja 600ml — 14,00
Água 4`)
    expect(r.errors).toEqual([])
    expect(r.items.map((i) => [i.name, i.category, i.price_cents])).toEqual([
      ['Picanha', 'Carnes', 8990],
      ['Fraldinha', 'Carnes', 6990],
      ['Cerveja 600ml', 'Bebidas', 1400],
      ['Água', 'Bebidas', 400],
    ])
  })

  test('preço com milhar', () => {
    expect(parseMenu('Rodízio completo - 1.234,50').items[0].price_cents).toBe(123450)
  })

  test('erros apontam a linha', () => {
    const r = parseMenu('Picanha;Carnes;abc\nCoca;Bebidas;6;muitos')
    expect(r.items).toEqual([])
    expect(r.errors.map((e) => [e.line, e.message])).toEqual([
      [1, 'Preço inválido: "abc"'],
      [2, 'Estoque inválido: "muitos"'],
    ])
  })
})

describe('slugify', () => {
  test('gera endereço válido', () => {
    expect(slugify('Churrasco Nobre')).toBe('churrasco-nobre')
    expect(slugify('  Bar do Zé & Cia!! ')).toBe('bar-do-ze-cia')
    expect(slugify('Ação')).toBe('acao')
  })
})
