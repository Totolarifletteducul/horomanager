// Affichage des montants (centimes -> « CHF 1'250.00 ») et des dates.

export function formaterMontant(centimes: number | null | undefined, devise = 'CHF'): string {
  if (centimes === null || centimes === undefined) return ''
  return new Intl.NumberFormat('fr-CH', { style: 'currency', currency: devise }).format(centimes / 100)
}

export function formaterDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-CH')
}

/** Date du jour au format AAAA-MM-JJ (fuseau local). */
export function aujourdhui(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
