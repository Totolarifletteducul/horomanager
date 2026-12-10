// =====================================================================
// Session de l'utilisateur et synchronisation, partagées par toute l'app.
// =====================================================================
import { computed, ref } from 'vue'
import { lireSession, seDeconnecter, type SessionLocale } from './api'
import { t } from './i18n'
import { connecter, db, deconnecter, effacerTout } from './powersync/db'
import type { Role } from './roles'

const CLE_HORS_LIGNE = 'horo_hors_ligne_simule'

export const session = ref<SessionLocale | null>(lireSession())
export const role = computed<Role | undefined>(() => session.value?.utilisateur.role)

/** Coupure simulée (outil de test) : gardée même si on ferme l'app. */
export const horsLigneSimule = ref(lireDrapeau())
export const enAttente = ref(0)

function lireDrapeau(): boolean {
  try {
    return localStorage.getItem(CLE_HORS_LIGNE) === '1'
  } catch {
    return false
  }
}

let minuterie: ReturnType<typeof setInterval> | undefined

/** Lance la synchro (au démarrage si une session existe, ou après connexion). */
export async function demarrerSynchro(): Promise<void> {
  if (!session.value) return
  minuterie ??= setInterval(async () => {
    enAttente.value = (await db.getUploadQueueStats()).count
  }, 1000)
  if (!horsLigneSimule.value) await connecter()
  // File des photos (chargée à part : elle n'est utile qu'une fois connecté)
  import('./photos/file').then((f) => f.demarrerFilePhotos()).catch(() => undefined)
}

export async function ouvrirSession(nouvelle: SessionLocale): Promise<void> {
  session.value = nouvelle
  await demarrerSynchro()
}

export async function basculerHorsLigne(): Promise<void> {
  horsLigneSimule.value = !horsLigneSimule.value
  try {
    localStorage.setItem(CLE_HORS_LIGNE, horsLigneSimule.value ? '1' : '0')
  } catch {
    // stockage indisponible : la coupure ne sera pas gardée au prochain démarrage
  }
  if (horsLigneSimule.value) await deconnecter()
  else await connecter()
}

/**
 * Déconnexion : efface la base locale de ce poste.
 * Renvoie false si l'utilisateur renonce (modifications pas encore envoyées).
 */
export async function fermerSession(): Promise<boolean> {
  const { count } = await db.getUploadQueueStats()
  if (count > 0 && !window.confirm(t('connexion.confirmerPerte', { n: count }))) return false
  clearInterval(minuterie)
  minuterie = undefined
  await import('./photos/file').then((f) => f.arreterFilePhotos(true)).catch(() => undefined)
  await effacerTout()
  await seDeconnecter().catch(() => undefined)
  session.value = null
  enAttente.value = 0
  return true
}
