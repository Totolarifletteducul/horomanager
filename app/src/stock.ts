// =====================================================================
// Stock : calculs (fonctions pures, testées dans tests/stock.test.ts).
// Le stock n'est jamais une quantité modifiée : c'est la somme du journal
// des mouvements, avec le même calcul que la vue stock_pieces de la base.
// =====================================================================

export type TypeMouvement = 'entree' | 'sortie' | 'reservation' | 'liberation' | 'correction'

/** SQL (base locale) : physique et réservé d'une pièce, comme stock_pieces. */
export const SQL_PHYSIQUE = `COALESCE(SUM(CASE m.type WHEN 'entree' THEN m.quantite WHEN 'sortie' THEN -m.quantite WHEN 'correction' THEN m.quantite ELSE 0 END), 0)`
export const SQL_RESERVE = `COALESCE(SUM(CASE m.type WHEN 'reservation' THEN m.quantite WHEN 'liberation' THEN -m.quantite ELSE 0 END), 0)`

export interface EtatStock { physique: number; reserve: number; disponible: number }

export function calculerStock(mouvements: readonly { type: string; quantite: number }[]): EtatStock {
  let physique = 0
  let reserve = 0
  for (const m of mouvements) {
    if (m.type === 'entree' || m.type === 'correction') physique += m.quantite
    else if (m.type === 'sortie') physique -= m.quantite
    else if (m.type === 'reservation') reserve += m.quantite
    else if (m.type === 'liberation') reserve -= m.quantite
  }
  return { physique, reserve, disponible: physique - reserve }
}

/** « À commander » : disponible au seuil ou en dessous (seuil 0 : seulement s'il manque). */
export function aCommander(disponible: number, seuil: number, enCommande = 0): boolean {
  const prevu = disponible + enCommande
  return seuil > 0 ? prevu <= seuil : prevu < 0
}

/** Quantité proposée : remonter à deux fois le seuil (au moins de quoi couvrir le manque). */
export function quantiteProposee(disponible: number, seuil: number, enCommande = 0): number {
  const prevu = disponible + enCommande
  return Math.max(1, Math.max(seuil * 2, 0) - prevu)
}

// ---------------------------------------------------------------------
// Recherche par calibre : « 2824 » trouve « ETA 2824-2 » ; « sw200 » trouve « Sellita SW 200-1 »
// ---------------------------------------------------------------------
export function normaliserCalibre(texte: string): string {
  return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

export function correspondCalibre(calibres: string | null | undefined, recherche: string): boolean {
  const q = normaliserCalibre(recherche)
  if (!q) return true
  return (calibres ?? '').split(/[,;/]+/).some((c) => normaliserCalibre(c).includes(q))
}

// ---------------------------------------------------------------------
// Proposition de commande, groupée par fournisseur
// ---------------------------------------------------------------------
export interface PieceStock {
  id: string; designation: string; reference: string | null; seuil_alerte: number
  disponible: number; en_commande: number; fournisseur_id: string | null; prix_achat_centimes: number | null
}
export interface Proposition { fournisseur_id: string | null; lignes: { piece: PieceStock; quantite: number }[] }

export function proposerCommandes(pieces: readonly PieceStock[]): Proposition[] {
  const groupes = new Map<string | null, Proposition>()
  for (const p of pieces) {
    if (!aCommander(p.disponible, p.seuil_alerte, p.en_commande)) continue
    const g = groupes.get(p.fournisseur_id) ?? { fournisseur_id: p.fournisseur_id, lignes: [] }
    g.lignes.push({ piece: p, quantite: quantiteProposee(p.disponible, p.seuil_alerte, p.en_commande) })
    groupes.set(p.fournisseur_id, g)
  }
  // fournisseur inconnu en dernier
  return [...groupes.values()].sort((a, b) => (a.fournisseur_id === null ? 1 : 0) - (b.fournisseur_id === null ? 1 : 0))
}

// ---------------------------------------------------------------------
// Inventaire et valeur
// ---------------------------------------------------------------------
/** Mouvement de correction à créer : compté - physique (0 = rien à faire). */
export function correctionInventaire(compte: number, physique: number): number {
  return compte - physique
}

/** Valeur du stock au prix d'achat (stock physique positif seulement). */
export function valeurStock(pieces: readonly { physique: number; prix_achat_centimes: number | null }[]): number {
  return pieces.reduce((s, p) => s + Math.max(0, p.physique) * (p.prix_achat_centimes ?? 0), 0)
}

/** Statut d'une commande d'après ses lignes (affichage hors-ligne ; la base fait foi). */
export function statutReception(lignes: readonly { quantite_commandee: number; quantite_recue: number }[]): 'aucune' | 'partielle' | 'complete' {
  if (lignes.every((l) => l.quantite_recue >= l.quantite_commandee)) return 'complete'
  return lignes.some((l) => l.quantite_recue > 0) ? 'partielle' : 'aucune'
}
