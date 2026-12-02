import { describe, test, expect } from 'vitest'
import { brl, centsToInput, digitsToCents, parseBRL, change, cashSuggestions } from './money'

describe('money', () => {
  test('brl', () => {
    expect(brl(1250)).toBe('R$ 12,50')
    expect(brl(0)).toBe('R$ 0,00')
    expect(brl(123456789)).toBe('R$ 1.234.567,89')
    expect(brl('105')).toBe('R$ 1,05')
  })
  test('centsToInput', () => {
    expect(centsToInput(5)).toBe('0,05')
    expect(centsToInput(123456)).toBe('1.234,56')
  })
  test('digitsToCents (entrada da direita para a esquerda)', () => {
    expect(digitsToCents('')).toBe(0)
    expect(digitsToCents('1')).toBe(1)
    expect(digitsToCents('1250')).toBe(1250)
    expect(digitsToCents('12,50')).toBe(1250)
    expect(digitsToCents('0005')).toBe(5)
    expect(digitsToCents('99999999999')).toBe(99_999_999)
  })
  test('parseBRL', () => {
    expect(parseBRL('12,50')).toBe(1250)
    expect(parseBRL('12.50')).toBe(1250)
    expect(parseBRL('12')).toBe(1200)
    expect(parseBRL('1.234,56')).toBe(123456)
    expect(parseBRL('1.234')).toBe(123400)
    expect(parseBRL('R$ 7,5')).toBe(750)
    expect(parseBRL('abc')).toBeNull()
    expect(parseBRL('1,234')).toBeNull()
    expect(parseBRL('')).toBeNull()
  })
  test('troco e sugestões', () => {
    expect(change(5000, 3157)).toBe(1843)
    expect(change(1000, 3157)).toBe(0)
    expect(cashSuggestions(3157)).toEqual([3157, 3500, 4000, 5000])
    expect(cashSuggestions(5000)).toEqual([5000, 6000, 10000, 20000])
  })
})
