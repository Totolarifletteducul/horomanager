// Mesures de réglage et tests d'étanchéité : écritures locales (synchronisées ensuite).
import type { Mesure, Moment, Position } from './mesures'
import { db } from './powersync/db'
import { session } from './session'

const maintenant = () => new Date().toISOString()
const atelier = () => session.value?.atelier.id ?? null
const membre = () => session.value?.utilisateur.membre_id ?? null

/**
 * Enregistre la mesure d'une position : modifie la ligne la plus récente de
 * ce poste si elle existe, sinon en crée une. On n'écrit que les champs donnés.
 */
export async function enregistrerMesure(reparationId: string, moment: Moment, position: Position,
  valeurs: Partial<Pick<Mesure, 'marche' | 'amplitude' | 'repere'>>, instrument?: string): Promise<void> {
  const h = maintenant()
  const existante = await db.getOptional<{ id: string }>(
    'SELECT id FROM mesures_reglage WHERE reparation_id = ? AND moment = ? AND position = ? ORDER BY mesure_le DESC LIMIT 1',
    [reparationId, moment, position])
  const colonnes: Record<string, number | null> = {}
  if ('marche' in valeurs) colonnes.marche_s_j = valeurs.marche ?? null
  if ('amplitude' in valeurs) colonnes.amplitude_deg = valeurs.amplitude ?? null
  if ('repere' in valeurs) colonnes.defaut_repere_ms = valeurs.repere ?? null
  if (existante) {
    const noms = Object.keys(colonnes)
    if (!noms.length) return
    await db.execute(`UPDATE mesures_reglage SET ${noms.map((n) => `${n} = ?`).join(', ')}, mesure_le = ?, updated_at = ? WHERE id = ?`,
      [...noms.map((n) => colonnes[n]), h, h, existante.id])
  } else {
    await db.execute(`INSERT INTO mesures_reglage (id, atelier_id, reparation_id, moment, position, marche_s_j, amplitude_deg, defaut_repere_ms, instrument, membre_id, mesure_le, created_at, updated_at)
      VALUES (uuid(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [atelier(), reparationId, moment, position, colonnes.marche_s_j ?? null, colonnes.amplitude_deg ?? null, colonnes.defaut_repere_ms ?? null,
       instrument ?? null, membre(), h, h, h])
  }
}

/** Import d'un fichier : une mesure par position lue. */
export async function importerMesures(reparationId: string, moment: Moment, mesures: readonly Mesure[], instrument: string): Promise<void> {
  for (const m of mesures) await enregistrerMesure(reparationId, moment, m.position, { marche: m.marche, amplitude: m.amplitude, repere: m.repere }, instrument)
}

export async function choisirProfil(reparationId: string, profil: string): Promise<void> {
  await db.execute('UPDATE reparations SET profil_tolerance = ?, updated_at = ? WHERE id = ?', [profil === 'standard' ? null : profil, maintenant(), reparationId])
}

export async function ajouterTestEtancheite(reparationId: string, t: { pression: number; resultat: 'ok' | 'echec'; methode: string; note: string }): Promise<void> {
  const h = maintenant()
  await db.execute(`INSERT INTO tests_etancheite (id, atelier_id, reparation_id, pression_bar, resultat, methode, note, teste_le, created_at, updated_at)
    VALUES (uuid(), ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [atelier(), reparationId, t.pression, t.resultat, t.methode || null, t.note || null, h, h, h])
}

export async function supprimerTestEtancheite(id: string): Promise<void> {
  await db.execute('DELETE FROM tests_etancheite WHERE id = ?', [id])
}
