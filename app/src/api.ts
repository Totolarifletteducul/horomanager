// =====================================================================
// Dialogue avec l'API PHP (connexion, jetons, envoi des modifications).
//
// - Le jeton d'accès (15 min) est gardé en mémoire et dans le stockage
//   local du navigateur, pour pouvoir rouvrir l'app hors-ligne.
// - Le jeton de rafraîchissement est dans un cookie httpOnly : le code
//   JavaScript ne le voit jamais. /api/auth/refresh le lit tout seul.
// =====================================================================

export interface Utilisateur {
  id: string
  prenom: string | null
  nom: string | null
  nom_affiche: string
  role: 'proprietaire' | 'horloger' | 'comptoir'
  membre_id: string
}

export interface SessionLocale {
  jeton_acces: string
  utilisateur: Utilisateur
  atelier: { id: string; nom: string }
}

const CLE_SESSION = 'horo_session'

export class ErreurApi extends Error {
  constructor(
    public statut: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}

export function lireSession(): SessionLocale | null {
  try {
    const brut = localStorage.getItem(CLE_SESSION)
    return brut ? (JSON.parse(brut) as SessionLocale) : null
  } catch {
    return null
  }
}

function ecrireSession(session: SessionLocale | null): void {
  try {
    if (session) localStorage.setItem(CLE_SESSION, JSON.stringify(session))
    else localStorage.removeItem(CLE_SESSION)
  } catch {
    // stockage indisponible (navigation privée stricte) : on garde la session en mémoire seulement
  }
}

async function appel(chemin: string, options: RequestInit = {}): Promise<Response> {
  return fetch(chemin, {
    credentials: 'same-origin',
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) },
  })
}

async function lireErreur(reponse: Response): Promise<ErreurApi> {
  try {
    const corps = await reponse.json()
    return new ErreurApi(reponse.status, corps?.erreur?.code ?? 'inconnu', corps?.erreur?.message ?? 'Erreur')
  } catch {
    return new ErreurApi(reponse.status, 'inconnu', `Erreur ${reponse.status}`)
  }
}

export type ResultatConnexion =
  | { type: 'connecte'; session: SessionLocale }
  | { type: 'choix'; jeton_choix: string; ateliers: { id: string; nom: string; role: string }[] }

export async function seConnecter(email: string, motDePasse: string): Promise<ResultatConnexion> {
  const reponse = await appel('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, mot_de_passe: motDePasse }),
  })
  if (!reponse.ok) throw await lireErreur(reponse)
  const corps = await reponse.json()
  if (corps.choix_atelier) {
    return { type: 'choix', jeton_choix: corps.jeton_choix, ateliers: corps.ateliers }
  }
  const session = corps as SessionLocale
  ecrireSession(session)
  return { type: 'connecte', session }
}

export async function choisirAtelier(jetonChoix: string, atelierId: string): Promise<SessionLocale> {
  const reponse = await appel('/api/auth/atelier', {
    method: 'POST',
    body: JSON.stringify({ jeton_choix: jetonChoix, atelier_id: atelierId }),
  })
  if (!reponse.ok) throw await lireErreur(reponse)
  const session = (await reponse.json()) as SessionLocale
  ecrireSession(session)
  return session
}

let rafraichissementEnCours: Promise<SessionLocale> | null = null

/** Nouveau jeton d'accès grâce au cookie (une seule demande à la fois). */
export function rafraichir(): Promise<SessionLocale> {
  rafraichissementEnCours ??= (async () => {
    try {
      const reponse = await appel('/api/auth/refresh', { method: 'POST' })
      if (!reponse.ok) throw await lireErreur(reponse)
      const session = (await reponse.json()) as SessionLocale
      ecrireSession(session)
      return session
    } finally {
      rafraichissementEnCours = null
    }
  })()
  return rafraichissementEnCours
}

/** Jeton encore valable au moins 30 secondes ? */
function jetonValable(jeton: string): boolean {
  try {
    const charge = JSON.parse(atob(jeton.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return typeof charge.exp === 'number' && charge.exp * 1000 > Date.now() + 30_000
  } catch {
    return false
  }
}

/**
 * Appel authentifié. Rafraîchit le jeton s'il est expiré ou refusé.
 * Une panne réseau remonte telle quelle (TypeError) : l'appelant réessaiera.
 */
export async function appelAuthentifie(chemin: string, options: RequestInit = {}): Promise<Response> {
  let session = lireSession()
  if (!session) throw new ErreurApi(401, 'non_authentifie', 'Connexion requise.')
  if (!jetonValable(session.jeton_acces)) session = await rafraichir()

  const avecJeton = (s: SessionLocale) =>
    appel(chemin, { ...options, headers: { ...(options.headers ?? {}), Authorization: `Bearer ${s.jeton_acces}` } })

  let reponse = await avecJeton(session)
  if (reponse.status === 401) {
    session = await rafraichir()
    reponse = await avecJeton(session)
  }
  return reponse
}

export async function jetonPowerSync(): Promise<{ token: string; endpoint: string; expires_at: string }> {
  const reponse = await appelAuthentifie('/api/powersync/token')
  if (!reponse.ok) throw await lireErreur(reponse)
  return reponse.json()
}

export interface ResultatEnvoi {
  rang: string
  table: string
  op: string
  id: string
  statut: 'ok' | 'refuse'
  message?: string
}

export async function envoyerModifications(batch: unknown[]): Promise<ResultatEnvoi[]> {
  const reponse = await appelAuthentifie('/api/powersync/upload', {
    method: 'POST',
    body: JSON.stringify({ batch }),
  })
  if (!reponse.ok) throw await lireErreur(reponse)
  const corps = await reponse.json()
  return corps.resultats as ResultatEnvoi[]
}

export async function seDeconnecter(): Promise<void> {
  try {
    await appel('/api/auth/logout', { method: 'POST' })
  } finally {
    ecrireSession(null)
  }
}

/** RGPD : anonymiser un client (propriétaire, en ligne uniquement). */
export async function anonymiserClient(id: string): Promise<void> {
  const reponse = await appelAuthentifie(`/api/clients/${id}/anonymiser`, { method: 'POST' })
  if (!reponse.ok) throw await lireErreur(reponse)
}

/** Envoie un devis, une facture ou un avoir par email (PDF fabriqué dans l'app). */
export async function envoyerDocument(type: 'devis' | 'facture' | 'avoir' | 'commande', id: string, pdfBase64: string, message = ''): Promise<string> {
  const reponse = await appelAuthentifie(`/api/documents/${type}/${id}/envoyer`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pdf: pdfBase64, message }),
  })
  if (!reponse.ok) throw await lireErreur(reponse)
  return ((await reponse.json()) as { envoye_a: string }).envoye_a
}

/** Portail client (public, sans connexion) : null si le lien est inconnu ou expiré. */
export async function suiviPublic(jeton: string): Promise<Record<string, unknown> | null> {
  const r = await fetch(`/api/suivi/${encodeURIComponent(jeton)}`)
  if (r.status === 404 || r.status === 400) return null
  if (!r.ok) throw new ErreurApi(r.status, 'suivi', 'Suivi indisponible')
  return (await r.json()) as Record<string, unknown>
}
