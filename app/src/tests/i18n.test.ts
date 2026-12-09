import { describe, expect, it } from 'vitest'
import { t } from '../i18n'
import fr from '../i18n/fr.json'

describe('traductions', () => {
  it('renvoie le texte français', () => {
    expect(t('menu.clients')).toBe('Clients')
  })
  it('remplace les valeurs entre accolades', () => {
    expect(t('synchro.enAttente', { n: 3 })).toBe('3 en attente')
  })
  it('affiche la clé si le texte manque (facile à repérer)', () => {
    expect(t('menu.inexistant')).toBe('menu.inexistant')
  })
  it('a un libellé pour chaque statut de réparation', () => {
    for (const s of ['recue', 'diagnostic', 'devis_envoye', 'attente_pieces', 'en_reparation',
      'controle_qualite', 'prete', 'rendue', 'annulee']) {
      expect((fr.statuts as Record<string, string>)[s]).toBeTruthy()
    }
  })
})
