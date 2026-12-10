import { describe, expect, it } from 'vitest'
import { chargeParHorloger, chiffreAffaires, crc32, creerZip, delaiMoyen, plusFrequents, tauxAcceptation, tempsVenduVsReel } from '../tableauDeBord'

const MAINTENANT = new Date('2026-12-10T12:00:00Z')

describe('tableau de bord', () => {
  it('délai moyen sur 30 jours', () => {
    expect(delaiMoyen([
      { date_reception: '2026-11-20T10:00:00Z', date_rendue: '2026-11-30T10:00:00Z' },  // 10 j
      { date_reception: '2026-12-01T10:00:00Z', date_rendue: '2026-12-06T10:00:00Z' },  // 5 j
      { date_reception: '2026-09-01T10:00:00Z', date_rendue: '2026-10-01T10:00:00Z' },  // trop ancien
      { date_reception: '2026-12-01T10:00:00Z', date_rendue: null },
    ], MAINTENANT)).toBe(7.5)
    expect(delaiMoyen([], MAINTENANT)).toBeNull()
  })
  it('taux d’acceptation des devis', () => {
    expect(tauxAcceptation([{ statut: 'accepte' }, { statut: 'accepte' }, { statut: 'refuse' }, { statut: 'envoye' }])).toBe(67)
    expect(tauxAcceptation([{ statut: 'envoye' }])).toBeNull()
  })
  it('charge par horloger : estimé - passé, 1 h par défaut', () => {
    expect(chargeParHorloger([
      { horloger_id: 'm', horloger: 'Marc', minutes_estimees: 180, minutes_passees: 60 },
      { horloger_id: 'm', horloger: 'Marc', minutes_estimees: null, minutes_passees: 0 },
      { horloger_id: 'm', horloger: 'Marc', minutes_estimees: 30, minutes_passees: 90 },
      { horloger_id: null, horloger: null, minutes_estimees: 30, minutes_passees: 0 },
    ])).toEqual([
      { horloger_id: 'm', horloger: 'Marc', nb: 3, heuresRestantes: 3 },
      { horloger_id: null, horloger: null, nb: 1, heuresRestantes: 0.5 },
    ])
  })
  it('temps vendu vs réel, réparti au prorata', () => {
    const r = tempsVenduVsReel([
      { reparation_id: 'a', prestation: 'Révision', minutes_vendues: 180 },
      { reparation_id: 'a', prestation: 'Étanchéité', minutes_vendues: 60 },
      { reparation_id: 'b', prestation: 'Révision', minutes_vendues: 180 },
    ], new Map([['a', 300], ['b', 180]]))
    expect(r).toEqual([
      { prestation: 'Révision', nb: 2, venduMoyen: 180, reelMoyen: 203, ecartPct: 13 },
      { prestation: 'Étanchéité', nb: 1, venduMoyen: 60, reelMoyen: 75, ecartPct: 25 },
    ])
  })
  it('plus fréquents, sans tenir compte de la casse', () => {
    expect(plusFrequents(['Omega', 'omega ', 'Rolex', null, '', 'Tudor', 'OMEGA'], 2)).toEqual([{ valeur: 'Omega', nb: 3 }, { valeur: 'Rolex', nb: 1 }])
  })
  it('chiffre d’affaires moins avoirs, panier moyen', () => {
    expect(chiffreAffaires([{ total: 30000 }, { total: 10000 }], [{ total: 5000 }])).toEqual({ ca: 35000, nbFactures: 2, panierMoyen: 17500 })
  })
})

describe('export ZIP', () => {
  it('CRC32 de référence', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
  it('archive lisible : signatures et nombre de fichiers', () => {
    const zip = creerZip([{ nom: 'clients.csv', contenu: 'a;b\n1;2\n' }, { nom: 'données.json', contenu: '{}' }])
    const v = new DataView(zip.buffer)
    expect(v.getUint32(0, true)).toBe(0x04034b50)
    expect(v.getUint32(zip.length - 22, true)).toBe(0x06054b50)
    expect(v.getUint16(zip.length - 12, true)).toBe(2)
  })
})
