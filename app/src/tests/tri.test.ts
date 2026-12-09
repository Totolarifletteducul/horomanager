import { describe, expect, it } from 'vitest'
import { trier } from '../tri'

describe('tri des tableaux', () => {
  const lignes = [
    { nom: 'Émile', prix: 120 },
    { nom: 'adrien', prix: 9 },
    { nom: '', prix: null },
    { nom: 'Zoé', prix: 45 },
  ]
  it('trie les textes à la française (accents, majuscules)', () => {
    expect(trier(lignes, 'nom', 'asc').map((l) => l.nom)).toEqual(['adrien', 'Émile', 'Zoé', ''])
  })
  it('trie les nombres dans l’ordre numérique', () => {
    expect(trier(lignes, 'prix', 'asc').map((l) => l.prix)).toEqual([9, 45, 120, null])
  })
  it('garde les valeurs vides en dernier, même en ordre décroissant', () => {
    expect(trier(lignes, 'prix', 'desc').map((l) => l.prix)).toEqual([120, 45, 9, null])
  })
  it('trie les numéros de réparation dans le bon ordre', () => {
    const r = [{ n: 'R-2026-0010' }, { n: 'R-2026-0002' }, { n: 'R-2025-0099' }]
    expect(trier(r, 'n', 'asc').map((x) => x.n)).toEqual(['R-2025-0099', 'R-2026-0002', 'R-2026-0010'])
  })
})
