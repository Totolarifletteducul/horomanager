import { describe, expect, it } from 'vitest'
import { lireMontant } from '../format'

describe('lireMontant', () => {
  it('lit les écritures suisses courantes en centimes', () => {
    expect(lireMontant('180')).toBe(18000)
    expect(lireMontant('180.50')).toBe(18050)
    expect(lireMontant('180,5')).toBe(18050)
    expect(lireMontant("1'250")).toBe(125000)
  })
  it('vide = pas de prix ; texte ou négatif = invalide', () => {
    expect(lireMontant('  ')).toBeNull()
    expect(lireMontant('abc')).toBeNull()
    expect(lireMontant('-5')).toBeNull()
  })
})
