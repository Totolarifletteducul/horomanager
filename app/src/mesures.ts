// =====================================================================
// Mesures de réglage (chronocomparateur) : calculs, tolérances, import CSV.
// Fonctions pures, testées dans tests/mesures.test.ts.
// Positions : CH cadran haut, CB cadran bas (à plat) ; PH, PB, PG, PD :
// couronne en haut, en bas, à gauche, à droite (pendu).
// =====================================================================

export const POSITIONS = ['CH', 'CB', 'PH', 'PB', 'PG', 'PD'] as const
export type Position = (typeof POSITIONS)[number]
export const A_PLAT: readonly Position[] = ['CH', 'CB']
export const PENDU: readonly Position[] = ['PH', 'PB', 'PG', 'PD']
export type Moment = 'avant' | 'apres'

export interface Mesure { position: Position; marche: number | null; amplitude: number | null; repere: number | null }
export type Grille = Record<Position, Mesure>

export function grilleVide(): Grille {
  return Object.fromEntries(POSITIONS.map((p) => [p, { position: p, marche: null, amplitude: null, repere: null }])) as Grille
}

/** Garde la mesure la plus récente par position (deux postes peuvent avoir saisi la même). */
export function construireGrille(lignes: readonly { position: string; marche_s_j: number | null; amplitude_deg: number | null; defaut_repere_ms: number | null; mesure_le: string }[]): Grille {
  const g = grilleVide()
  const dates: Partial<Record<Position, string>> = {}
  for (const l of lignes) {
    const p = l.position as Position
    if (!POSITIONS.includes(p) || (dates[p] && dates[p]! >= l.mesure_le)) continue
    dates[p] = l.mesure_le
    g[p] = { position: p, marche: l.marche_s_j, amplitude: l.amplitude_deg, repere: l.defaut_repere_ms }
  }
  return g
}

const moyenne = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null)
const arrondi1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10)

export interface Synthese {
  marcheMoyenne: number | null     // s/j, sur les positions mesurées
  ecartMax: number | null          // plus grande marche - plus petite (s/j)
  amplitudePlat: number | null     // moyenne CH, CB
  amplitudePendu: number | null    // moyenne PH, PB, PG, PD
  chuteAmplitude: number | null    // plat - pendu (degrés)
  repereMax: number | null         // ms
  nbPositions: number
}

export function synthese(g: Grille): Synthese {
  const marches = POSITIONS.map((p) => g[p].marche).filter((v): v is number => v !== null)
  const plat = A_PLAT.map((p) => g[p].amplitude).filter((v): v is number => v !== null)
  const pendu = PENDU.map((p) => g[p].amplitude).filter((v): v is number => v !== null)
  const reperes = POSITIONS.map((p) => g[p].repere).filter((v): v is number => v !== null)
  const ap = moyenne(plat)
  const apd = moyenne(pendu)
  return {
    marcheMoyenne: arrondi1(moyenne(marches)),
    ecartMax: marches.length >= 2 ? arrondi1(Math.max(...marches) - Math.min(...marches)) : null,
    amplitudePlat: ap === null ? null : Math.round(ap),
    amplitudePendu: apd === null ? null : Math.round(apd),
    chuteAmplitude: ap !== null && apd !== null ? Math.round(ap - apd) : null,
    repereMax: reperes.length ? Math.max(...reperes) : null,
    nbPositions: POSITIONS.filter((p) => g[p].marche !== null || g[p].amplitude !== null).length,
  }
}

// ---------------------------------------------------------------------
// Tolérances
// ---------------------------------------------------------------------
export interface Tolerance {
  moyenne_min: number; moyenne_max: number   // s/j
  ecart_max: number                          // s/j entre positions
  amplitude_min_plat: number; amplitude_min_pendu: number
  chute_max: number                          // degrés
  repere_max: number                         // ms
  marche_position_min: number; marche_position_max: number // s/j, chaque position
}

/** Profils par défaut (réglables par le propriétaire dans Paramètres). */
export const PROFILS_DEFAUT: Record<string, Tolerance> = {
  standard:    { moyenne_min: -5, moyenne_max: 15, ecart_max: 20, amplitude_min_plat: 250, amplitude_min_pendu: 220, chute_max: 60, repere_max: 1.0, marche_position_min: -15, marche_position_max: 25 },
  chronometre: { moyenne_min: -4, moyenne_max: 6, ecart_max: 10, amplitude_min_plat: 270, amplitude_min_pendu: 240, chute_max: 50, repere_max: 0.6, marche_position_min: -8, marche_position_max: 10 },
  vintage:     { moyenne_min: -10, moyenne_max: 30, ecart_max: 30, amplitude_min_plat: 220, amplitude_min_pendu: 180, chute_max: 70, repere_max: 1.5, marche_position_min: -20, marche_position_max: 40 },
}

/** Profils de l'atelier : défauts + réglages enregistrés (champ par champ). */
export function profilsAtelier(json: string | null | undefined): Record<string, Tolerance> {
  let perso: Record<string, Partial<Tolerance>> = {}
  try { perso = json ? JSON.parse(json) : {} } catch { perso = {} }
  const resultat: Record<string, Tolerance> = {}
  for (const nom of new Set([...Object.keys(PROFILS_DEFAUT), ...Object.keys(perso)])) {
    resultat[nom] = { ...(PROFILS_DEFAUT[nom] ?? PROFILS_DEFAUT.standard), ...(perso[nom] ?? {}) }
  }
  return resultat
}

export type Verdict = 'ok' | 'hors' | null   // null : pas mesuré

const entre = (v: number | null, min: number, max: number): Verdict => (v === null ? null : v >= min && v <= max ? 'ok' : 'hors')

export function verdicts(s: Synthese, t: Tolerance) {
  return {
    marcheMoyenne: entre(s.marcheMoyenne, t.moyenne_min, t.moyenne_max),
    ecartMax: entre(s.ecartMax, 0, t.ecart_max),
    amplitudePlat: entre(s.amplitudePlat, t.amplitude_min_plat, 400),
    amplitudePendu: entre(s.amplitudePendu, t.amplitude_min_pendu, 400),
    chuteAmplitude: entre(s.chuteAmplitude, -400, t.chute_max),
    repereMax: entre(s.repereMax, 0, t.repere_max),
  }
}

export function verdictCase(champ: 'marche' | 'amplitude' | 'repere', v: number | null, position: Position, t: Tolerance): Verdict {
  if (champ === 'marche') return entre(v, t.marche_position_min, t.marche_position_max)
  if (champ === 'amplitude') return entre(v, A_PLAT.includes(position) ? t.amplitude_min_plat : t.amplitude_min_pendu, 400)
  return entre(v, 0, t.repere_max)
}

/** Lecture d'une case : « +5 », « -3,5 », vide = pas de mesure ; NaN = invalide. */
export function lireValeur(texte: string): number | null {
  const s = texte.trim().replace(',', '.').replace(/^\+/, '')
  if (s === '') return null
  const v = Number(s)
  return Number.isFinite(v) ? v : Number.NaN
}

export function valeurValide(champ: 'marche' | 'amplitude' | 'repere', v: number | null): boolean {
  if (v === null) return true
  if (Number.isNaN(v)) return false
  if (champ === 'marche') return Math.abs(v) <= 99999
  if (champ === 'amplitude') return Number.isInteger(v) && v >= 0 && v <= 400
  return v >= 0 && v < 1000
}

// ---------------------------------------------------------------------
// Import CSV d'un chronocomparateur
// ---------------------------------------------------------------------
const NOMS_POSITIONS: Record<string, Position> = {
  ch: 'CH', du: 'CH', dialup: 'CH', cadranhaut: 'CH', hu: 'CH',
  cb: 'CB', dd: 'CB', dialdown: 'CB', cadranbas: 'CB', hd: 'CB',
  ph: 'PH', cu: 'PH', crownup: 'PH', couronnehaut: 'PH', '9h': 'PH', '9u': 'PH',
  pb: 'PB', cd: 'PB', crowndown: 'PB', couronnebas: 'PB', '3h': 'PB', '3u': 'PB',
  pg: 'PG', cl: 'PG', crownleft: 'PG', couronnegauche: 'PG', '6h': 'PG', '6u': 'PG',
  pd: 'PD', cr: 'PD', crownright: 'PD', couronnedroite: 'PD', '12h': 'PD', '12u': 'PD',
}

const cle = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')

export interface ResultatImport { mesures: Mesure[]; ignorees: number; erreur?: 'entetes' | 'vide' }

/**
 * Lit un fichier CSV exporté : séparateur ; , ou tabulation ; colonnes
 * reconnues par leur en-tête (position, marche/rate, amplitude, repère/beat error).
 */
export function importerCsv(texte: string): ResultatImport {
  const lignes = texte.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
  if (lignes.length < 2) return { mesures: [], ignorees: 0, erreur: 'vide' }
  const sep = [';', '\t', ','].find((s) => lignes[0].includes(s)) ?? ';'
  const entetes = lignes[0].split(sep).map(cle)
  const trouver = (...mots: string[]) => entetes.findIndex((e) => mots.some((m) => e.includes(m)))
  const iPos = trouver('position', 'pos')
  const iMarche = trouver('marche', 'rate', 'gang', 'sj', 'spd')
  const iAmpl = trouver('amplitude', 'ampl', 'amp')
  const iRep = trouver('repere', 'beaterror', 'beat', 'abfall', 'be')
  if (iPos < 0 || (iMarche < 0 && iAmpl < 0)) return { mesures: [], ignorees: 0, erreur: 'entetes' }
  const nombre = (v: string | undefined) => {
    if (v === undefined) return null
    const s = v.trim().replace(/[^\d,.+-]/g, '').replace(',', '.')
    if (!s) return null
    const n = Number(s)
    return Number.isFinite(n) ? n : null
  }
  const mesures = new Map<Position, Mesure>()
  let ignorees = 0
  for (const l of lignes.slice(1)) {
    // une virgule décimale avec séparateur virgule est ambiguë : on n'accepte que ; et tab dans ce cas
    const c = l.split(sep)
    const p = NOMS_POSITIONS[cle(c[iPos] ?? '')]
    if (!p) { ignorees++; continue }
    const ampl = nombre(c[iAmpl])
    mesures.set(p, { position: p, marche: iMarche >= 0 ? nombre(c[iMarche]) : null,
      amplitude: ampl === null ? null : Math.round(ampl), repere: iRep >= 0 ? nombre(c[iRep]) : null })
  }
  return { mesures: [...mesures.values()], ignorees }
}
