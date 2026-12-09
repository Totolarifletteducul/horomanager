// =====================================================================
// Clients et montres : recherche et détection de doublons.
// Fonctions pures (sans base de données), testées dans tests/clients.test.ts.
// =====================================================================

export interface ClientResume {
  id: string
  civilite?: string | null
  prenom?: string | null
  nom: string
  email?: string | null
  telephone?: string | null
  ville?: string | null
}

/** Minuscules, sans accents, espaces simplifiés : « Zoé  MÜLLER » -> « zoe muller ». */
export function normaliser(texte: string | null | undefined): string {
  return (texte ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Téléphone comparable : uniquement les chiffres, sans indicatif.
 * +41 79 123 45 67, 0041791234567 et 079 123 45 67 donnent tous « 791234567 ».
 * Même chose pour la France (+33 6… / 06…). On garde les 9 derniers chiffres,
 * la longueur d'un numéro national suisse ou français sans le 0.
 */
export function normaliserTelephone(tel: string | null | undefined): string {
  const chiffres = (tel ?? '').replace(/\D/g, '')
  if (chiffres.length < 6) return ''
  return chiffres.slice(-9)
}

export function normaliserEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase()
}

/** N° de série comparable : sans espaces, tirets, points ; majuscules. */
export function normaliserSerie(serie: string | null | undefined): string {
  return (serie ?? '').replace(/[\s.\-/]/g, '').toUpperCase()
}

export function nomComplet(c: Pick<ClientResume, 'prenom' | 'nom'>): string {
  return [c.prenom, c.nom].filter(Boolean).join(' ')
}

/**
 * Recherche instantanée : chaque mot tapé doit se retrouver dans le nom, le
 * prénom, l'email ou la ville ; une suite de chiffres est cherchée dans le téléphone.
 * Les résultats dont le nom commence par la recherche passent en premier.
 */
export function chercherClients<T extends ClientResume>(clients: readonly T[], recherche: string): T[] {
  const mots = normaliser(recherche).split(' ').filter(Boolean)
  if (mots.length === 0) return [...clients]

  // Uniquement des chiffres (et espaces, +, tirets…) : c'est un numéro de téléphone.
  // On ignore les 0 du début pour que « 079 123 » trouve « +41 79 123 45 67 ».
  if (/^[\d\s+().\/-]+$/.test(recherche)) {
    const chiffres = recherche.replace(/\D/g, '').replace(/^0+/, '')
    if (chiffres.length >= 3) {
      return clients.filter((c) => (c.telephone ?? '').replace(/\D/g, '').includes(chiffres))
    }
  }

  const resultats = clients.filter((c) => {
    const texte = normaliser(`${c.prenom ?? ''} ${c.nom} ${c.email ?? ''} ${c.ville ?? ''}`)
    return mots.every((mot) => texte.includes(mot))
  })
  const debut = mots[0]
  return resultats.sort((a, b) => {
    const ra = normaliser(a.nom).startsWith(debut) || normaliser(a.prenom).startsWith(debut) ? 0 : 1
    const rb = normaliser(b.nom).startsWith(debut) || normaliser(b.prenom).startsWith(debut) ? 0 : 1
    return ra - rb || normaliser(a.nom).localeCompare(normaliser(b.nom), 'fr')
  })
}

export interface Doublon<T> {
  client: T
  raison: 'telephone' | 'email'
}

/** Clients existants avec le même téléphone ou le même email (hors client en cours de modification). */
export function trouverDoublons<T extends ClientResume>(
  clients: readonly T[],
  saisie: { telephone?: string | null; email?: string | null },
  exclureId?: string,
): Doublon<T>[] {
  const tel = normaliserTelephone(saisie.telephone)
  const email = normaliserEmail(saisie.email)
  const trouves: Doublon<T>[] = []
  for (const c of clients) {
    if (c.id === exclureId) continue
    if (tel && normaliserTelephone(c.telephone) === tel) trouves.push({ client: c, raison: 'telephone' })
    else if (email && normaliserEmail(c.email) === email) trouves.push({ client: c, raison: 'email' })
  }
  return trouves
}

export function emailValide(email: string): boolean {
  return email.trim() === '' || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())
}
