import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BadgeStatut from '../components/ui/BadgeStatut.vue'
import TableauTriable from '../components/ui/TableauTriable.vue'
import { COULEURS_STATUT, STATUTS } from '../statuts'

describe('badge de statut', () => {
  it('affiche le libellé en français', () => {
    const w = mount(BadgeStatut, { props: { statut: 'controle_qualite' } })
    expect(w.text()).toBe('Contrôle qualité')
  })
  it('chaque statut a sa propre couleur', () => {
    const fonds = STATUTS.map((s) => COULEURS_STATUT[s].fond)
    expect(new Set(fonds).size).toBe(STATUTS.length)
  })
})

describe('tableau triable', () => {
  const colonnes = [{ cle: 'nom', titre: 'Nom' }, { cle: 'age', titre: 'Âge' }]
  const lignes = [{ id: '1', nom: 'Bernard', age: 50 }, { id: '2', nom: 'Alice', age: 30 }]

  it('trie quand on clique sur le titre, puis inverse au deuxième clic', async () => {
    const w = mount(TableauTriable, { props: { colonnes, lignes } })
    const premiereCellule = () => w.find('tbody tr td').text()
    expect(premiereCellule()).toBe('Bernard')
    await w.findAll('th button')[0].trigger('click')
    expect(premiereCellule()).toBe('Alice')
    await w.findAll('th button')[0].trigger('click')
    expect(premiereCellule()).toBe('Bernard')
  })
  it('signale la ligne choisie', async () => {
    const w = mount(TableauTriable, { props: { colonnes, lignes } })
    await w.find('tbody tr').trigger('click')
    expect(w.emitted('choisir')?.[0]).toEqual([lignes[0]])
  })
})
