// =====================================================================
// Traductions. Tous les textes de l'interface sont dans fr.json.
// Plus tard : de.json, it.json (même structure).
// Usage : t('menu.clients'), t('synchro.enAttente', { n: 3 })
// =====================================================================
import fr from './fr.json'

type Dictionnaire = { [cle: string]: string | Dictionnaire }

const langues: Record<string, Dictionnaire> = { fr }
let langue = 'fr'

export function choisirLangue(code: string): void {
  if (langues[code]) langue = code
}

export function t(cle: string, valeurs: Record<string, string | number> = {}): string {
  let noeud: string | Dictionnaire | undefined = langues[langue]
  for (const morceau of cle.split('.')) {
    noeud = typeof noeud === 'object' ? noeud[morceau] : undefined
  }
  if (typeof noeud !== 'string') return cle   // clé manquante : visible, facile à repérer
  return noeud.replace(/\{(\w+)\}/g, (_, nom: string) => String(valeurs[nom] ?? `{${nom}}`))
}
