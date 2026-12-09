// Voir / envoyer le PDF d'un document.
import { envoyerDocument } from '../api'
import type { TypeDocument } from './documentPdf'
import { donneesDocument } from './donnees'

export async function voirPdf(type: TypeDocument, id: string): Promise<void> {
  const { creerPdf, ouvrirPdf } = await import('./navigateur')   // PDFKit chargé seulement quand on en a besoin
  ouvrirPdf(await creerPdf(await donneesDocument(type, id)))
}

/** Renvoie l'adresse à laquelle le document est parti. */
export async function envoyerPdf(type: TypeDocument, id: string, message = ''): Promise<string> {
  const { creerPdf, blobEnBase64 } = await import('./navigateur')
  const donnees = await donneesDocument(type, id)
  if (donnees.numero === null) throw new Error('provisoire')
  return envoyerDocument(type, id, await blobEnBase64(await creerPdf(donnees)), message)
}
