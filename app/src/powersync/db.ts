// =====================================================================
// Base locale PowerSync + connexion au service de synchronisation.
//
// L'app lit et écrit TOUJOURS dans la base locale (SQLite dans le
// navigateur). PowerSync s'occupe du reste :
//   - descente : les données de l'atelier arrivent du serveur en continu ;
//   - montée   : les modifications locales partent vers l'API
//                (/api/powersync/upload) dès que le réseau est là.
// =====================================================================
import { PowerSyncDatabase, type CommonPowerSyncDatabase } from '@powersync/web'
import { ref } from 'vue'
import { ErreurApi, envoyerModifications, jetonPowerSync } from '../api'
import { AppSchema } from './schema'

export const db = new PowerSyncDatabase({
  schema: AppSchema,
  database: {
    dbFilename: 'horomanager.db',
    // Pas de « worker partagé » entre onglets : la synchronisation tourne dans
    // l'onglet lui-même. Avantage pour les tests : le mode « Offline » de
    // Chrome (F12 > Network) la coupe vraiment.
    enableMultiTabs: false,
  },
})

/** Modifications refusées par le serveur (affichées à l'utilisateur). */
export interface Refus {
  quand: string
  table: string
  op: string
  message: string
}
export const refus = ref<Refus[]>([])

/** Vrai si le serveur refuse la session (mot de passe changé, compte désactivé…). */
export const sessionExpiree = ref(false)

type EcouteurRefus = (r: Refus) => void
const ecouteursRefus: EcouteurRefus[] = []
export function surRefus(ecouteur: EcouteurRefus): void {
  ecouteursRefus.push(ecouteur)
}

function noterRefus(table: string, op: string, message: string) {
  const r = { quand: new Date().toLocaleTimeString('fr-CH'), table, op, message }
  refus.value = [r, ...refus.value].slice(0, 20)
  ecouteursRefus.forEach((f) => f(r))
}

function verifierSession(erreur: unknown): void {
  if (erreur instanceof ErreurApi && erreur.statut === 401) sessionExpiree.value = true
}

// ---------------------------------------------------------------------
// Authentification auprès de PowerSync : jeton de 5 minutes fourni par l'API
// ---------------------------------------------------------------------
let jetonEnCache: { token: string; expire: number } | null = null
// En développement, PowerSync est joint via le proxy de Vite (/powersync) :
// même adresse que l'app, donc aucun blocage entre ports par le navigateur.
const ADRESSE_DEV = `${window.location.origin}/powersync`
let adressePowerSync: string = import.meta.env.VITE_POWERSYNC_URL ?? ADRESSE_DEV

const authentificateur = {
  async resolveCredentials(): Promise<string> {
    if (jetonEnCache && jetonEnCache.expire > Date.now() + 20_000) return jetonEnCache.token
    const reponse = await jetonPowerSync().catch((e) => {
      verifierSession(e)
      throw e
    })
    sessionExpiree.value = false
    jetonEnCache = { token: reponse.token, expire: new Date(reponse.expires_at).getTime() }
    if (!import.meta.env.DEV) adressePowerSync = reponse.endpoint
    return reponse.token
  },
  invalidateCredentials(): void {
    jetonEnCache = null
  },
}

// ---------------------------------------------------------------------
// Envoi des modifications locales, transaction par transaction
// ---------------------------------------------------------------------
async function envoyer({ database }: { database: CommonPowerSyncDatabase }): Promise<void> {
  for (;;) {
    const transaction = await database.getNextCrudTransaction()
    if (!transaction) return

    const batch = transaction.crud.map((op) => ({
      op: op.op,
      table: op.table,
      id: op.id,
      data: op.opData ?? {},
    }))

    try {
      const resultats = await envoyerModifications(batch)
      for (const r of resultats) {
        if (r.statut === 'refuse') noterRefus(r.table, r.op, r.message ?? 'Refusé')
      }
    } catch (erreur) {
      verifierSession(erreur)
      // Réseau coupé, serveur indisponible, session à renouveler : on garde la
      // transaction, PowerSync réessaiera automatiquement dans quelques secondes.
      if (!(erreur instanceof ErreurApi) || erreur.statut >= 500 || erreur.statut === 401 || erreur.statut === 429) {
        throw erreur
      }
      // Lot refusé en entier (400/403) : le renvoyer ne servirait à rien.
      noterRefus(batch[0]?.table ?? '?', batch[0]?.op ?? '?', erreur.message)
    }
    // Les refus sont « consommés » : la version du serveur redescend et
    // remplace la modification locale refusée.
    await transaction.complete()
  }
}

export async function connecter(): Promise<void> {
  // L'adresse du service vient de l'API (premier jeton)
  await authentificateur.resolveCredentials().catch(() => undefined)
  await db.connect({
    powerSyncEndpoint: adressePowerSync,
    authenticator: authentificateur,
    upload: envoyer,
  })
}

export async function deconnecter(): Promise<void> {
  await db.disconnect()
}

/** Déconnexion de l'utilisateur : on efface aussi la base locale. */
export async function effacerTout(): Promise<void> {
  jetonEnCache = null
  sessionExpiree.value = false
  refus.value = []
  await db.disconnectAndClear()
}
