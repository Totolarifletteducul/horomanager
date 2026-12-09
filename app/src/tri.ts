// Tri des lignes d'un tableau : textes à la française (accents, majuscules),
// nombres dans l'ordre numérique, valeurs vides toujours en dernier.
export type Sens = 'asc' | 'desc'

const comparateur = new Intl.Collator('fr', { sensitivity: 'base', numeric: true })

export function comparer(a: unknown, b: unknown): number {
  const videA = a === null || a === undefined || a === ''
  const videB = b === null || b === undefined || b === ''
  if (videA || videB) return videA === videB ? 0 : videA ? 1 : -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return comparateur.compare(String(a), String(b))
}

export function trier<T extends Record<string, unknown>>(lignes: readonly T[], cle: keyof T, sens: Sens): T[] {
  const facteur = sens === 'asc' ? 1 : -1
  return [...lignes].sort((x, y) => {
    const resultat = comparer(x[cle], y[cle])
    // les vides restent en dernier quel que soit le sens
    const vide = (v: unknown) => v === null || v === undefined || v === ''
    if (vide(x[cle]) || vide(y[cle])) return resultat
    return resultat * facteur
  })
}
