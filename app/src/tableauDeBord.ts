// =====================================================================
// Tableau de bord : statistiques (fonctions pures, testées dans
// tests/tableauDeBord.test.ts). Tout est calculé sur la base locale :
// à jour même hors-ligne.
// =====================================================================

const JOUR = 86_400_000

export function joursEntre(debut: string, fin: string | Date): number {
  return Math.floor((new Date(fin).getTime() - new Date(debut).getTime()) / JOUR)
}

/** Délai moyen réception -> restitution (jours) des montres rendues ces N derniers jours. */
export function delaiMoyen(rendues: readonly { date_reception: string; date_rendue: string | null }[], maintenant: Date, periodeJours = 30): number | null {
  const depuis = maintenant.getTime() - periodeJours * JOUR
  const d = rendues.filter((r) => r.date_rendue && new Date(r.date_rendue).getTime() >= depuis)
    .map((r) => (new Date(r.date_rendue!).getTime() - new Date(r.date_reception).getTime()) / JOUR)
  return d.length ? Math.round((d.reduce((a, b) => a + b, 0) / d.length) * 10) / 10 : null
}

/** Taux d'acceptation : acceptés / (acceptés + refusés), en %. */
export function tauxAcceptation(devis: readonly { statut: string }[]): number | null {
  const acceptes = devis.filter((d) => d.statut === 'accepte').length
  const refuses = devis.filter((d) => d.statut === 'refuse').length
  return acceptes + refuses ? Math.round((acceptes / (acceptes + refuses)) * 100) : null
}

/** Charge par horloger : réparations en cours, heures estimées restantes. */
export interface ChargeReparation { horloger_id: string | null; horloger: string | null; minutes_estimees: number | null; minutes_passees: number }
export const MINUTES_PAR_DEFAUT = 60   // réparation sans devis ni prestation : 1 h estimée

export function chargeParHorloger(reparations: readonly ChargeReparation[]) {
  const parHorloger = new Map<string, { horloger: string | null; nb: number; minutesRestantes: number }>()
  for (const r of reparations) {
    const cle = r.horloger_id ?? ''
    const g = parHorloger.get(cle) ?? { horloger: r.horloger, nb: 0, minutesRestantes: 0 }
    g.nb++
    g.minutesRestantes += Math.max(0, (r.minutes_estimees ?? MINUTES_PAR_DEFAUT) - r.minutes_passees)
    parHorloger.set(cle, g)
  }
  return [...parHorloger.entries()]
    .map(([id, g]) => ({ horloger_id: id || null, horloger: g.horloger, nb: g.nb, heuresRestantes: Math.round((g.minutesRestantes / 60) * 10) / 10 }))
    .sort((a, b) => b.heuresRestantes - a.heuresRestantes)
}

/**
 * Temps vendu vs temps réel par prestation. Pour une réparation à plusieurs
 * prestations, le temps réel est réparti au prorata du temps vendu.
 */
export interface LigneVendue { reparation_id: string; prestation: string; minutes_vendues: number }
export function tempsVenduVsReel(lignes: readonly LigneVendue[], reelParReparation: ReadonlyMap<string, number>) {
  const venduParRep = new Map<string, number>()
  for (const l of lignes) venduParRep.set(l.reparation_id, (venduParRep.get(l.reparation_id) ?? 0) + l.minutes_vendues)
  const parPrestation = new Map<string, { vendu: number; reel: number; nb: number }>()
  for (const l of lignes) {
    const totalVendu = venduParRep.get(l.reparation_id) ?? 0
    const reel = reelParReparation.get(l.reparation_id)
    if (!totalVendu || reel === undefined) continue
    const p = parPrestation.get(l.prestation) ?? { vendu: 0, reel: 0, nb: 0 }
    p.vendu += l.minutes_vendues
    p.reel += (reel * l.minutes_vendues) / totalVendu
    p.nb++
    parPrestation.set(l.prestation, p)
  }
  return [...parPrestation.entries()]
    .map(([prestation, p]) => ({ prestation, nb: p.nb, venduMoyen: Math.round(p.vendu / p.nb), reelMoyen: Math.round(p.reel / p.nb),
      ecartPct: Math.round(((p.reel - p.vendu) / p.vendu) * 100) }))
    .sort((a, b) => b.nb - a.nb)
}

/** Les plus fréquents (marques, calibres), sans tenir compte des majuscules ni des espaces. */
export function plusFrequents(valeurs: readonly (string | null)[], n = 5): { valeur: string; nb: number }[] {
  const compte = new Map<string, { valeur: string; nb: number }>()
  for (const v of valeurs) {
    const propre = v?.trim()
    if (!propre) continue
    const cle = propre.toLowerCase().replace(/\s+/g, ' ')
    const c = compte.get(cle) ?? { valeur: propre, nb: 0 }
    c.nb++
    compte.set(cle, c)
  }
  return [...compte.values()].sort((a, b) => b.nb - a.nb || a.valeur.localeCompare(b.valeur)).slice(0, n)
}

/** Chiffre d'affaires TTC (montants arrondis à payer) moins les avoirs, et panier moyen. */
export function chiffreAffaires(factures: readonly { total: number }[], avoirs: readonly { total: number }[]) {
  const ca = factures.reduce((s, f) => s + f.total, 0) - avoirs.reduce((s, a) => s + a.total, 0)
  return { ca, nbFactures: factures.length, panierMoyen: factures.length ? Math.round(ca / factures.length) : null }
}

// ---------------------------------------------------------------------
// Export de toutes les données (portabilité RGPD) : ZIP sans compression
// ---------------------------------------------------------------------
const TABLE_CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(octets: Uint8Array): number {
  let c = 0xffffffff
  for (const o of octets) c = TABLE_CRC[(c ^ o) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Archive ZIP (méthode « stockée ») : s'ouvre avec l'explorateur Windows ou le Finder. */
export function creerZip(fichiers: readonly { nom: string; contenu: string | Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder()
  const locaux: Uint8Array[] = []
  const centraux: Uint8Array[] = []
  let decalage = 0
  for (const f of fichiers) {
    const nom = enc.encode(f.nom)
    const donnees = typeof f.contenu === 'string' ? enc.encode(f.contenu) : f.contenu
    const crc = crc32(donnees)
    const local = new Uint8Array(30 + nom.length)
    const v = new DataView(local.buffer)
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true) // UTF-8
    v.setUint16(8, 0, true); v.setUint32(14, crc, true); v.setUint32(18, donnees.length, true); v.setUint32(22, donnees.length, true)
    v.setUint16(26, nom.length, true)
    local.set(nom, 30)
    const central = new Uint8Array(46 + nom.length)
    const w = new DataView(central.buffer)
    w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true)
    w.setUint32(16, crc, true); w.setUint32(20, donnees.length, true); w.setUint32(24, donnees.length, true)
    w.setUint16(28, nom.length, true); w.setUint32(42, decalage, true)
    central.set(nom, 46)
    locaux.push(local, donnees)
    centraux.push(central)
    decalage += local.length + donnees.length
  }
  const tailleCentral = centraux.reduce((s, c) => s + c.length, 0)
  const fin = new Uint8Array(22)
  const x = new DataView(fin.buffer)
  x.setUint32(0, 0x06054b50, true); x.setUint16(8, fichiers.length, true); x.setUint16(10, fichiers.length, true)
  x.setUint32(12, tailleCentral, true); x.setUint32(16, decalage, true)
  const tout = new Uint8Array(decalage + tailleCentral + 22)
  let pos = 0
  for (const morceau of [...locaux, ...centraux, fin]) { tout.set(morceau, pos); pos += morceau.length }
  return tout
}
