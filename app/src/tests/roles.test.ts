import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { destination, peutVoir, voitMarges } from '../roles'

// Le routeur importe la session, qui ouvre la base locale : on la remplace par un faux.
vi.mock('../session', () => ({ session: ref(null), role: ref(undefined) }))

describe('droits par rôle', () => {
  it('une page sans restriction est visible par tous', () => {
    expect(peutVoir('comptoir', undefined)).toBe(true)
  })
  it('le comptoir ne voit pas les marges', () => {
    expect(voitMarges('comptoir')).toBe(false)
    expect(voitMarges('horloger')).toBe(true)
    expect(voitMarges('proprietaire')).toBe(true)
  })
  it('sans connexion, on est renvoyé vers la connexion', () => {
    expect(destination({}, false, undefined)).toBe('connexion')
    expect(destination({ public: true }, false, undefined)).toBe('ok')
  })
  it('les Paramètres sont refusés au comptoir', async () => {
    const { routes } = await import('../router')
    const parametres = routes.find((r) => r.name === 'parametres')!
    expect(destination(parametres.meta!, true, 'comptoir')).toBe('interdit')
    expect(destination(parametres.meta!, true, 'horloger')).toBe('ok')
    expect(destination(parametres.meta!, true, 'proprietaire')).toBe('ok')
  })
  it("l'outil de test de synchro est réservé au propriétaire", async () => {
    const { routes } = await import('../router')
    const outil = routes.find((r) => r.name === 'outil-synchro')!
    expect(destination(outil.meta!, true, 'horloger')).toBe('interdit')
    expect(destination(outil.meta!, true, 'proprietaire')).toBe('ok')
  })
  it('le menu contient les 8 modules prévus', async () => {
    const { routes } = await import('../router')
    const noms = routes.filter((r) => r.meta?.menu).map((r) => r.name)
    for (const n of ['tableau-de-bord', 'reparations', 'clients', 'montres', 'devis-factures', 'stock', 'fournisseurs', 'parametres']) {
      expect(noms).toContain(n)
    }
  })
})
