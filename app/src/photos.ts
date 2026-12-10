// =====================================================================
// Photos : règles (fonctions pures, testées dans tests/photos.test.ts).
// Le fichier n'est jamais dans la base : seulement sa clé de stockage.
// =====================================================================
import type { Role } from './roles'

export const TYPES_PHOTO = ['reception', 'diagnostic', 'apres', 'piece', 'autre'] as const
export type TypePhoto = (typeof TYPES_PHOTO)[number]

export const COTE_MAX = 2000      // pixels, plus grand côté
export const QUALITE_JPEG = 0.8

/** Dimensions après réduction (le plus grand côté à 2000 px au plus, jamais agrandi). */
export function dimensionsReduites(largeur: number, hauteur: number, max = COTE_MAX): { largeur: number; hauteur: number } {
  const plusGrand = Math.max(largeur, hauteur)
  if (plusGrand <= max) return { largeur, hauteur }
  const r = max / plusGrand
  return { largeur: Math.round(largeur * r), hauteur: Math.round(hauteur * r) }
}

/** Clé de stockage, calculée hors-ligne ; l'API signe l'envoi vers exactement celle-ci. */
export function cleStockage(atelierId: string, reparationId: string, photoId: string): string {
  return `${atelierId}/${reparationId}/${photoId}.jpg`
}

/** Les photos de réception prouvent l'état au dépôt : le comptoir ne les retire pas. */
export function peutSupprimer(role: Role | undefined, type: string): boolean {
  if (!role) return false
  return !(role === 'comptoir' && type === 'reception')
}

/** Type proposé selon le statut de la réparation. */
export function typeParDefaut(statut: string): TypePhoto {
  if (statut === 'recue') return 'reception'
  if (['controle_qualite', 'prete', 'rendue'].includes(statut)) return 'apres'
  return 'diagnostic'
}

export const ETATS_FICHIER = { 0: 'envoi', 1: 'telechargement', 2: 'suppression', 3: 'ok', 4: 'archive' } as const
