import { describe, expect, it, vi } from 'vitest'

// donnees.ts importe la base locale et la session : remplacées par des faux
vi.mock('../powersync/db', () => ({ db: {} }))
vi.mock('../session', () => ({ session: { value: null } }))

const { champsModifies } = await import('../donnees')

describe('modification partielle', () => {
  it("n'envoie que les champs changés", () => {
    expect(champsModifies({ nom: 'Dupont', ville: 'Genève', tel: '079' }, { nom: 'Dupont', ville: 'Carouge', tel: '079' }))
      .toEqual({ ville: 'Carouge' })
  })
  it('un champ vidé devient NULL', () => {
    expect(champsModifies({ email: 'a@b.ch' }, { email: '' })).toEqual({ email: null })
  })
  it('rien de changé : rien à écrire', () => {
    expect(champsModifies({ nom: 'A', notes: null }, { nom: 'A', notes: '' })).toEqual({})
  })
})
