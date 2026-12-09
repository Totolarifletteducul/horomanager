// Création du fichier PDF dans le navigateur (aucun service extérieur).
import { PDFDocument, registerStdFonts } from 'pdfkit'
import Helvetica from 'pdfkit/standard-fonts/Helvetica'
import HelveticaBold from 'pdfkit/standard-fonts/HelveticaBold'
import QRCode from 'qrcode'
import { SwissQRBill } from 'swissqrbill/pdf'
import { contenuEpc, montantAPayer, totaux } from '../facturation'
import { dessinerDocument, titreDocument, type DonneesDocument } from './documentPdf'

// Dans le navigateur, PDFKit ne charge pas seul les polices standard : on les enregistre.
registerStdFonts(Helvetica, HelveticaBold)

export async function creerPdf(d: DonneesDocument): Promise<Blob> {
  const donnees = { ...d }
  if (d.blocPaiement === 'epc' && d.atelier.iban) {
    const reste = montantAPayer(totaux(d.lignes).ttc, d.devise) - (d.dejaPaye ?? 0)
    donnees.qrEpcPng = await QRCode.toDataURL(
      contenuEpc({ beneficiaire: d.atelier.nom, iban: d.atelier.iban, montantCentimes: Math.max(0, reste), communication: titreDocument(d) }),
      { errorCorrectionLevel: 'M', margin: 0, width: 400 },
    )
  }
  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, info: { Title: titreDocument(d), Author: d.atelier.nom } })
  const morceaux: Uint8Array[] = []
  const fini = new Promise<Blob>((resolve, reject) => {
    doc.on('data', (m: Uint8Array) => morceaux.push(m))
    doc.on('end', () => resolve(new Blob(morceaux as BlobPart[], { type: 'application/pdf' })))
    doc.on('error', reject)
  })
  dessinerDocument(doc as unknown as PDFKit.PDFDocument, donnees, SwissQRBill as never)
  doc.end()
  return fini
}

/** Ouvre le PDF dans un nouvel onglet (le lecteur de Chrome permet d'imprimer et d'enregistrer). */
export function ouvrirPdf(blob: Blob): void {
  const url = URL.createObjectURL(blob)
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 120_000)
}

/** Télécharge un fichier (PDF, CSV). */
export function telecharger(blob: Blob, nom: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nom
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export async function blobEnBase64(blob: Blob): Promise<string> {
  const octets = new Uint8Array(await blob.arrayBuffer())
  let binaire = ''
  for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000))
  return btoa(binaire)
}
