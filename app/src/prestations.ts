// =====================================================================
// Catalogue des prestations de l'atelier (Paramètres > Prestations).
// Chaque atelier a le sien (la base le range par atelier). Une prestation
// n'est jamais supprimée, seulement désactivée : les anciens devis gardent
// leurs lignes. Fonctions pures, testées dans tests/prestations.test.ts.
// =====================================================================
import { lireMontant } from './format'

export interface Prestation {
  libelle: string
  description?: string | null
  prix_centimes: number          // HT
  temps_minutes: number | null
  garantie_mois: number | null
}

/** Liste type proposée à un nouvel atelier : à ajuster ensuite (prix HT). */
export const PRESTATIONS_COURANTES: readonly Prestation[] = [
  { libelle: 'Révision complète — automatique', prix_centimes: 45000, temps_minutes: 240, garantie_mois: 24 },
  { libelle: 'Révision complète — manuelle', prix_centimes: 38000, temps_minutes: 180, garantie_mois: 24 },
  { libelle: 'Révision complète — chronographe', prix_centimes: 65000, temps_minutes: 300, garantie_mois: 24 },
  { libelle: 'Révision — quartz', prix_centimes: 15000, temps_minutes: 60, garantie_mois: 12 },
  { libelle: 'Changement de pile', prix_centimes: 2500, temps_minutes: 10, garantie_mois: 6 },
  { libelle: "Test et joints d'étanchéité", prix_centimes: 6000, temps_minutes: 30, garantie_mois: 12 },
  { libelle: 'Remplacement verre saphir', prix_centimes: 18000, temps_minutes: 45, garantie_mois: 12 },
  { libelle: 'Polissage boîte et bracelet', prix_centimes: 22000, temps_minutes: 120, garantie_mois: 0 },
  { libelle: 'Réglage de marche', prix_centimes: 8000, temps_minutes: 40, garantie_mois: 6 },
  { libelle: 'Diagnostic', prix_centimes: 5000, temps_minutes: 30, garantie_mois: 0 },
]

const cle = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Prestations courantes que l'atelier n'a pas encore (comparées par libellé). */
export function prestationsManquantes(existantes: readonly { libelle: string }[], modele: readonly Prestation[] = PRESTATIONS_COURANTES): Prestation[] {
  const deja = new Set(existantes.map((p) => cle(p.libelle)))
  return modele.filter((p) => !deja.has(cle(p.libelle)))
}

export interface FormulairePrestation { libelle: string; description: string; prix: string; temps: string; garantie: string }
export type ErreurPrestation = 'libelle' | 'prix' | 'temps' | 'garantie'

const entierOuVide = (texte: string): number | null => {
  const s = texte.trim()
  if (s === '') return null
  return /^\d{1,5}$/.test(s) ? Number(s) : Number.NaN
}

/** Lit le formulaire : la prestation prête à enregistrer, ou le premier champ invalide. */
export function lirePrestation(f: FormulairePrestation): { ok: true; valeur: Prestation } | { ok: false; erreur: ErreurPrestation } {
  const libelle = f.libelle.trim()
  if (!libelle || libelle.length > 200) return { ok: false, erreur: 'libelle' }
  const prix = f.prix.trim() === '' ? 0 : lireMontant(f.prix)
  if (prix === null || !Number.isInteger(prix) || prix < 0) return { ok: false, erreur: 'prix' }
  const temps = entierOuVide(f.temps)
  if (Number.isNaN(temps)) return { ok: false, erreur: 'temps' }
  const garantie = entierOuVide(f.garantie)
  if (Number.isNaN(garantie) || (garantie !== null && garantie > 120)) return { ok: false, erreur: 'garantie' }
  return { ok: true, valeur: { libelle, description: f.description.trim() || null, prix_centimes: prix, temps_minutes: temps, garantie_mois: garantie } }
}
