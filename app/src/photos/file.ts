// =====================================================================
// File des photos : système de pièces jointes de PowerSync (AttachmentQueue,
// SDK web 2.x). Hors-ligne, la photo est gardée dans le navigateur
// (IndexedDB) et envoyée vers le stockage S3 dès le retour du réseau, par
// une adresse pré-signée de l'API. Les photos des réparations en cours sont
// aussi téléchargées sur chaque poste (consultables hors-ligne) ; les
// autres sont lues à la demande quand on est connecté.
// =====================================================================
import { AttachmentQueue, IndexDBFileSystemStorageAdapter, type AttachmentRecord, type RemoteStorageAdapter } from '@powersync/web'
import { ref } from 'vue'
import { appelAuthentifie, ErreurApi } from '../api'
import { cleStockage, dimensionsReduites, QUALITE_JPEG, type TypePhoto } from '../photos'
import { db } from '../powersync/db'
import { horsLigneSimule, session } from '../session'

interface Meta { cle: string; reparation_id: string }

/** Dernier problème d'envoi (affiché dans l'onglet Photos ; vidé au premier envoi réussi). */
export const erreurEnvoi = ref<string | null>(null)
const lireMeta = (a: AttachmentRecord): Meta => JSON.parse(a.metaData ?? '{}') as Meta

async function json<T>(chemin: string, corps: unknown): Promise<T> {
  const r = await appelAuthentifie(chemin, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) })
  if (!r.ok) throw new ErreurApi(r.status, 'photo', `Photo : erreur ${r.status}`)
  return (await r.json()) as T
}

async function urlLecture(cle: string): Promise<string> {
  return (await json<{ lecture_url: string }>('/api/photos/lecture', { cle })).lecture_url
}

const stockageDistant: RemoteStorageAdapter = {
  async uploadFile(donnees, a) {
    if (horsLigneSimule.value) throw new Error('hors-ligne')   // réessayé plus tard
    const m = lireMeta(a)
    const photoId = m.cle.split('/').pop()?.replace('.jpg', '')
    let etape = 'adresse'
    try {
      const p = await json<{ upload_url: string; entetes: Record<string, string> }>('/api/photos/presign',
        { reparation_id: m.reparation_id, taille_octets: donnees.byteLength, type: 'image/jpeg', photo_id: photoId })
      const { 'Content-Length': _taille, ...entetes } = p.entetes   // le navigateur la met lui-même
      etape = 'stockage'
      const r = await fetch(p.upload_url, { method: 'PUT', headers: entetes, body: donnees })
      if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text().catch(() => '')).slice(0, 160)}`)
      erreurEnvoi.value = null
    } catch (e) {
      // ex. « stockage : Failed to fetch » = stockage injoignable ou refusé par le navigateur
      erreurEnvoi.value = `${etape} : ${e instanceof Error ? e.message : String(e)}`
      console.warn('[photos] envoi impossible', erreurEnvoi.value)
      throw e
    }
  },
  async downloadFile(a) {
    if (horsLigneSimule.value) throw new Error('hors-ligne')
    const r = await fetch(await urlLecture(lireMeta(a).cle))
    if (!r.ok) throw new Error(`Téléchargement photo : ${r.status}`)
    return r.arrayBuffer()
  },
  async deleteFile() {
    // Le fichier reste dans le stockage (nettoyage des fichiers orphelins : étape D1).
  },
}

export const stockageLocal = new IndexDBFileSystemStorageAdapter('horomanager-photos')
let file: AttachmentQueue | null = null

/** Démarre la file (après connexion). Sans danger si elle tourne déjà. */
export async function demarrerFilePhotos(): Promise<void> {
  if (file) return
  file = new AttachmentQueue({
    db,
    localStorage: stockageLocal,
    remoteStorage: stockageDistant,
    syncIntervalMs: 20_000,
    archivedCacheLimit: 200,
    watchAttachments: (surChangement, signal) => {
      // Photos des réparations en cours : gardées sur ce poste
      db.watch(
        `SELECT p.id, p.cle_s3, p.reparation_id FROM photos p JOIN reparations r ON r.id = p.reparation_id
          WHERE r.statut NOT IN ('rendue', 'annulee')`, [],
        { onResult: async (res) => {
          const lignes = (res.rows?._array ?? []) as { id: string; cle_s3: string; reparation_id: string }[]
          await surChangement(lignes.map((l) => ({ id: l.id, fileExtension: 'jpg', mediaType: 'image/jpeg',
            metaData: JSON.stringify({ cle: l.cle_s3, reparation_id: l.reparation_id }) })))
        } },
        { signal },
      )
    },
  })
  await file.startSync()
}

/** Relance tout de suite les envois en attente (sinon : toutes les 20 secondes). */
export async function reessayerEnvois(): Promise<void> {
  if (!file) await demarrerFilePhotos()
  await file!.syncStorage()
}

export async function arreterFilePhotos(effacer = false): Promise<void> {
  await file?.stopSync()
  file = null
  if (effacer) await stockageLocal.clear().catch(() => undefined)
}

// ---------------------------------------------------------------------
// Compression : 2000 px max, JPEG 80 %. Redessiner l'image dans un canvas
// supprime toutes les métadonnées EXIF, dont la localisation GPS.
// ---------------------------------------------------------------------
export async function compresser(fichier: Blob): Promise<{ donnees: ArrayBuffer; largeur: number; hauteur: number }> {
  const image = await createImageBitmap(fichier, { imageOrientation: 'from-image' })
  const { largeur, hauteur } = dimensionsReduites(image.width, image.height)
  const toile = document.createElement('canvas')
  toile.width = largeur
  toile.height = hauteur
  const ctx = toile.getContext('2d')
  if (!ctx) throw new Error('canvas indisponible')
  ctx.drawImage(image, 0, 0, largeur, hauteur)
  image.close()
  const blob = await new Promise<Blob>((ok, ko) => toile.toBlob((b) => (b ? ok(b) : ko(new Error('compression'))), 'image/jpeg', QUALITE_JPEG))
  return { donnees: await blob.arrayBuffer(), largeur, hauteur }
}

/** Ajoute une photo : compressée, gardée localement, ligne « photos » créée dans la même transaction. */
export async function ajouterPhoto(reparationId: string, type: TypePhoto, legende: string, fichier: Blob): Promise<string> {
  if (!file) await demarrerFilePhotos()
  const { donnees, largeur, hauteur } = await compresser(fichier)
  const atelierId = session.value?.atelier.id ?? ''
  const id = (await db.get<{ id: string }>('SELECT uuid() AS id')).id
  const cle = cleStockage(atelierId, reparationId, id)
  const h = new Date().toISOString()
  await file!.saveFile({
    id, data: donnees, fileExtension: 'jpg', mediaType: 'image/jpeg',
    metaData: JSON.stringify({ cle, reparation_id: reparationId }),
    updateHook: async (tx) => {
      await tx.execute(`INSERT INTO photos (id, atelier_id, reparation_id, cle_s3, type, legende, taille_octets, largeur, hauteur, membre_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, atelierId, reparationId, cle, type, legende.trim() || null, donnees.byteLength, largeur, hauteur, session.value?.utilisateur.membre_id ?? null, h, h])
    },
  })
  return id
}

export async function supprimerPhoto(id: string): Promise<void> {
  if (file) await file.deleteFile({ id, updateHook: async (tx) => { await tx.execute('DELETE FROM photos WHERE id = ?', [id]) } })
  else await db.execute('DELETE FROM photos WHERE id = ?', [id])
}

// ---------------------------------------------------------------------
// Affichage : fichier local si présent, sinon adresse de lecture (en ligne).
// ---------------------------------------------------------------------
const cacheUrls = new Map<string, string>()

export async function urlPhoto(id: string, cle: string): Promise<string | null> {
  const enCache = cacheUrls.get(id)
  if (enCache) return enCache
  const a = await db.getOptional<{ local_uri: string | null }>('SELECT local_uri FROM attachments WHERE id = ?', [id])
  if (a?.local_uri && (await stockageLocal.fileExists(a.local_uri).catch(() => false))) {
    const donnees = await stockageLocal.readFile(a.local_uri, { mediaType: 'image/jpeg' })
    const url = URL.createObjectURL(new Blob([donnees], { type: 'image/jpeg' }))
    cacheUrls.set(id, url)
    return url
  }
  if (horsLigneSimule.value || !navigator.onLine) return null
  try {
    return await urlLecture(cle)   // valable 10 minutes : pas mise en cache
  } catch {
    return null
  }
}
