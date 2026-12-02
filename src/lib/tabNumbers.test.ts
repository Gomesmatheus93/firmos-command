import { test, expect } from 'vitest'
import { tabLabel, tabNumber } from './tabNumbers'

test('reconhece o número da comanda', () => {
  expect(tabNumber('07')).toBe(7)
  expect(tabNumber('7')).toBe(7)
  expect(tabNumber('Mesa 12')).toBe(12)
  expect(tabNumber('comanda 003')).toBe(3)
  expect(tabNumber('João')).toBeNull()
  expect(tabNumber('Mesa 5 varanda')).toBeNull()
  expect(tabNumber('0')).toBeNull()
  expect(tabLabel(7)).toBe('07')
  expect(tabLabel(120)).toBe('120')
})
