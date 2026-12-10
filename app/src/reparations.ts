// =====================================================================
// Réparations : règles métier côté app (fonctions pures, testées dans
// tests/reparations.test.ts). La base reste l'arbitre final (contrôle
// qualité obligatoire, numérotation, historique).
// =====================================================================
import type { Statut } from './statuts'

/** Colonnes du tableau de suivi, dans l'ordre du travail à l'établi. */
export const COLONNES_SUIVI: Statut[] = [
  'recue', 'diagnostic', 'devis_envoye', 'attente_pieces', 'en_reparation', 'controle_qualite', 'prete',
]
/** Statuts « terminés » : hors du tableau de suivi. */
export const STATUTS_TERMINES: Statut[] = ['rendue', 'annulee']

// ---------------------------------------------------------------------
// État à la réception (cases à cocher)
// ---------------------------------------------------------------------
export interface EtatReception {
  rayures_boite: boolean
  rayures_verre: boolean
  bracelet_abime: boolean
  couronne_abimee: boolean
  fonctionne: boolean
  etancheite_annoncee: boolean
  ecrin: boolean
  papiers: boolean
  maillons: number
  remarques: string
}

export const ETAT_VIDE: EtatReception = {
  rayures_boite: false, rayures_verre: false, bracelet_abime: false, couronne_abimee: false,
  fonctionne: true, etancheite_annoncee: false, ecrin: false, papiers: false, maillons: 0, remarques: '',
}

export function lireEtat(json: string | null | undefined): EtatReception {
  try {
    return { ...ETAT_VIDE, ...(json ? JSON.parse(json) : {}) }
  } catch {
    return { ...ETAT_VIDE }
  }
}

// ---------------------------------------------------------------------
// Contrôle qualité (obligatoire avant « prête »)
// Chaque point est « OK » (true) ou « non applicable » ('na', ex. étanchéité
// d'une montre vintage), avec une raison facultative. Valide quand aucun
// point ne reste à faire. Ancien format (true / false) toujours lu.
// ---------------------------------------------------------------------
export const POINTS_CONTROLE = ['marche', 'amplitude', 'reserve_marche', 'etancheite', 'proprete', 'fonctions'] as const
export type PointControle = (typeof POINTS_CONTROLE)[number]
export type EtatPoint = true | 'na' | false
export type ControleQualite = Record<PointControle, EtatPoint> & {
  valide: boolean; note?: string; le?: string; raisons?: Partial<Record<PointControle, string>>
}

/** État lisible d'un point dans un contrôle enregistré : 'ok', 'na' ou null (pas fait). */
export function etatPoint(controle: Record<string, unknown> | null | undefined, p: PointControle): 'ok' | 'na' | null {
  const v = controle?.[p]
  return v === true ? 'ok' : v === 'na' ? 'na' : null
}

/** Le contrôle n'est valide que si chaque point est OK ou non applicable. */
export function construireControle(points: Partial<Record<PointControle, EtatPoint>>, note = '',
  raisons: Partial<Record<PointControle, string>> = {}): ControleQualite {
  const complet = Object.fromEntries(POINTS_CONTROLE.map((p) => [p, points[p] === true ? true : points[p] === 'na' ? 'na' : false])) as Record<PointControle, EtatPoint>
  const raisonsNa = Object.fromEntries(POINTS_CONTROLE
    .filter((p) => complet[p] === 'na' && raisons[p]?.trim())
    .map((p) => [p, raisons[p]!.trim()])) as Partial<Record<PointControle, string>>
  return {
    ...complet,
    valide: POINTS_CONTROLE.every((p) => complet[p] !== false),
    note,
    ...(Object.keys(raisonsNa).length ? { raisons: raisonsNa } : {}),
    le: new Date().toISOString(),
  }
}

export function controleValide(json: string | null | undefined): boolean {
  try {
    return json ? JSON.parse(json).valide === true : false
  } catch {
    return false
  }
}

/** Raison pour laquelle on ne peut pas passer à ce statut (null = c'est possible). */
export function blocageStatut(nouveau: Statut, controleQualiteJson: string | null | undefined): 'controle_requis' | null {
  if ((nouveau === 'prete' || nouveau === 'rendue') && !controleValide(controleQualiteJson)) return 'controle_requis'
  return null
}

// ---------------------------------------------------------------------
// Date promise proposée
// ---------------------------------------------------------------------
/** Ajoute n jours ouvrés (lundi-vendredi). */
export function ajouterJoursOuvres(depart: Date, n: number): Date {
  const d = new Date(depart)
  let restants = n
  while (restants > 0) {
    d.setDate(d.getDate() + 1)
    const jour = d.getDay()
    if (jour !== 0 && jour !== 6) restants--
  }
  return d
}

/**
 * Délai proposé selon le temps de la prestation : petite intervention
 * (≤ 30 min, ex. pile) en 1 jour ouvré, réglage/étanchéité (≤ 1 h 30) en
 * 5 jours, révision complète en 15 jours. Modifiable à la main.
 */
export function delaiJours(tempsMinutes: number | null | undefined): number {
  if (tempsMinutes === null || tempsMinutes === undefined) return 10
  if (tempsMinutes <= 30) return 1
  if (tempsMinutes <= 90) return 5
  return 15
}

export function proposerDatePromise(reception: Date, tempsMinutes?: number | null): string {
  const d = ajouterJoursOuvres(reception, delaiJours(tempsMinutes))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------------------------------------------------------------------
// Alertes
// ---------------------------------------------------------------------
export type Alerte = 'en_retard' | 'bloquee' | 'devis_sans_reponse' | 'non_retiree'

export interface DonneesAlerte {
  statut: string
  date_promise: string | null
  depuis: string | null          // date du dernier changement de statut
  devis_envoye_le?: string | null // devis envoyé et sans réponse
}

function joursEntre(debut: string, fin: Date): number {
  return Math.floor((fin.getTime() - new Date(debut).getTime()) / 86_400_000)
}

export function alertes(r: DonneesAlerte, maintenant: Date, delaiBlocage = 7): Alerte[] {
  const liste: Alerte[] = []
  if (STATUTS_TERMINES.includes(r.statut as Statut)) return liste
  const aujourdhui = `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, '0')}-${String(maintenant.getDate()).padStart(2, '0')}`
  if (r.statut !== 'prete' && r.date_promise && r.date_promise.slice(0, 10) < aujourdhui) liste.push('en_retard')
  if (r.statut !== 'prete' && r.depuis && joursEntre(r.depuis, maintenant) > delaiBlocage) liste.push('bloquee')
  if (r.statut === 'devis_envoye' && r.devis_envoye_le && joursEntre(r.devis_envoye_le, maintenant) >= 7) liste.push('devis_sans_reponse')
  if (r.statut === 'prete' && r.depuis && joursEntre(r.depuis, maintenant) > delaiBlocage) liste.push('non_retiree')
  return liste
}

// ---------------------------------------------------------------------
// Temps passé
// ---------------------------------------------------------------------
export function formaterDuree(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`
}

export function minutesEntre(debut: string, fin: Date | string): number {
  return Math.max(0, Math.round((new Date(fin).getTime() - new Date(debut).getTime()) / 60_000))
}

// ---------------------------------------------------------------------
// QR code / portail
// ---------------------------------------------------------------------
/** Extrait le jeton du portail d'un texte scanné (URL complète ou jeton seul). */
export function jetonDepuisScan(texte: string): string | null {
  const m = texte.trim().match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s*$/i)
  return m ? m[1].toLowerCase() : null
}
