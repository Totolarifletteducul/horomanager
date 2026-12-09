// Statuts d'une réparation : libellé (fr.json) et couleur, une par statut.
// Les couleurs restent lisibles en mode clair comme en mode sombre.
import { t } from './i18n'

export const STATUTS = [
  'recue', 'diagnostic', 'devis_envoye', 'attente_pieces', 'en_reparation',
  'controle_qualite', 'prete', 'rendue', 'annulee',
] as const

export type Statut = (typeof STATUTS)[number]

/** Couleur de fond et de texte, clair puis sombre. */
export const COULEURS_STATUT: Record<Statut, { fond: string; texte: string; fondSombre: string; texteSombre: string }> = {
  recue:            { fond: '#e8eef6', texte: '#1f4e79', fondSombre: '#1d2c3b', texteSombre: '#9cc3ea' },
  diagnostic:       { fond: '#efe7f7', texte: '#5b2a86', fondSombre: '#2e2240', texteSombre: '#c9a7ec' },
  devis_envoye:     { fond: '#fdf0d9', texte: '#8a5300', fondSombre: '#3a2c14', texteSombre: '#f2c27a' },
  attente_pieces:   { fond: '#fde4d6', texte: '#9a3b0c', fondSombre: '#3d2316', texteSombre: '#f4a77e' },
  en_reparation:    { fond: '#dff1f3', texte: '#0b5d66', fondSombre: '#15353a', texteSombre: '#86d3dc' },
  controle_qualite: { fond: '#e6eafc', texte: '#2f3f9e', fondSombre: '#222845', texteSombre: '#a9b5f5' },
  prete:            { fond: '#dff3e1', texte: '#1e6b26', fondSombre: '#18331b', texteSombre: '#8fdc97' },
  rendue:           { fond: '#ecebe7', texte: '#4a4945', fondSombre: '#2b2b29', texteSombre: '#c4c2bc' },
  annulee:          { fond: '#f8e1df', texte: '#9b1c13', fondSombre: '#3b1d1b', texteSombre: '#f29c95' },
}

export function estStatut(valeur: string): valeur is Statut {
  return (STATUTS as readonly string[]).includes(valeur)
}

export function libelleStatut(statut: string): string {
  return estStatut(statut) ? t(`statuts.${statut}`) : statut
}
