import { describe, expect, it } from 'vitest'
import {
  chercherClients, emailValide, normaliserSerie, normaliserTelephone, trouverDoublons, type ClientResume,
} from '../clients'

const clients: ClientResume[] = [
  { id: '1', prenom: 'Zoé', nom: 'Müller', email: 'zoe.muller@exemple.ch', telephone: '+41 79 123 45 67', ville: 'Genève' },
  { id: '2', prenom: 'Jean', nom: 'Dupont', email: 'jean@dupont.fr', telephone: '06 12 34 56 78', ville: 'Annemasse' },
  { id: '3', prenom: 'Anne', nom: 'Muller-Favre', email: null, telephone: '022 345 67 89', ville: 'Carouge' },
]

describe('recherche de clients', () => {
  it('trouve sans tenir compte des accents ni des majuscules', () => {
    expect(chercherClients(clients, 'MULLER').map((c) => c.id)).toEqual(['1', '3'])
    expect(chercherClients(clients, 'zoe').map((c) => c.id)).toEqual(['1'])
  })
  it('combine plusieurs mots (prénom + nom)', () => {
    expect(chercherClients(clients, 'anne muller').map((c) => c.id)).toEqual(['3'])
  })
  it('trouve par téléphone, quels que soient les espaces', () => {
    expect(chercherClients(clients, '79 123').map((c) => c.id)).toEqual(['1'])
    expect(chercherClients(clients, '0612345678').map((c) => c.id)).toEqual(['2'])
  })
  it('trouve par email et par ville', () => {
    expect(chercherClients(clients, 'dupont.fr').map((c) => c.id)).toEqual(['2'])
    expect(chercherClients(clients, 'carouge').map((c) => c.id)).toEqual(['3'])
  })
  it('recherche vide : tous les clients', () => {
    expect(chercherClients(clients, '  ')).toHaveLength(3)
  })
})

describe('détection des doublons', () => {
  it('même téléphone écrit autrement (+41 / 0041 / 0…)', () => {
    expect(normaliserTelephone('+41 79 123 45 67')).toBe(normaliserTelephone('079 123 45 67'))
    expect(normaliserTelephone('0041791234567')).toBe('791234567')
    const d = trouverDoublons(clients, { telephone: '079 123 45 67' })
    expect(d).toEqual([{ client: clients[0], raison: 'telephone' }])
  })
  it('même email, majuscules et espaces ignorés', () => {
    const d = trouverDoublons(clients, { email: '  Jean@Dupont.FR ' })
    expect(d.map((x) => [x.client.id, x.raison])).toEqual([['2', 'email']])
  })
  it('ignore le client en cours de modification', () => {
    expect(trouverDoublons(clients, { telephone: '+41791234567' }, '1')).toEqual([])
  })
  it('un numéro trop court ou vide ne déclenche rien', () => {
    expect(trouverDoublons(clients, { telephone: '12', email: '' })).toEqual([])
  })
})

describe('divers', () => {
  it('n° de série comparé sans espaces ni tirets', () => {
    expect(normaliserSerie('k 12-345.67')).toBe(normaliserSerie('K1234567'))
  })
  it('valide le format des emails (vide accepté)', () => {
    expect(emailValide('')).toBe(true)
    expect(emailValide('a@b.ch')).toBe(true)
    expect(emailValide('pas-un-email')).toBe(false)
  })
})
