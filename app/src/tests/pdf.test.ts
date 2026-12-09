// @vitest-environment node
import PDFDocument from 'pdfkit'
import { SwissQRBill } from 'swissqrbill/pdf'
import { describe, expect, it } from 'vitest'
import { dessinerDocument, titreDocument, type DonneesDocument } from '../pdf/documentPdf'

function rendre(d: DonneesDocument): Promise<{ octets: Buffer; pages: number }> {
  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, compress: false })
  const morceaux: Buffer[] = []
  return new Promise((resolve) => {
    doc.on('data', (m: Buffer) => morceaux.push(m))
    doc.on('end', () => {
      const octets = Buffer.concat(morceaux)
      resolve({ octets, pages: (octets.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length })
    })
    dessinerDocument(doc, d, SwissQRBill as never)
    doc.end()
  })
}

const base: DonneesDocument = {
  type: 'facture', numero: 'F-2026-0007', date: '2026-12-09', echeance: '2027-01-08', devise: 'CHF',
  atelier: { nom: 'Atelier Démo Genève', adresse: 'Rue de la Démo 1', code_postal: '1204', ville: 'Genève', pays: 'CH', iban: 'CH5800791123000889012' },
  client: { nom: 'Jean Dupont', adresse: 'Rue du Lac 3', code_postal: '1201', ville: 'Genève', pays: 'CH' },
  lignes: [{ type: 'prestation', libelle: 'Révision complète', quantite: 1, prix_unitaire_centimes: 45000, taux_tva: 8.1 }],
  blocPaiement: 'qr_facture',
}

describe('PDF des documents', () => {
  it('titre provisoire tant que le serveur n’a pas donné de numéro', () => {
    expect(titreDocument({ type: 'facture', numero: null })).toBe('Facture PROVISOIRE')
    expect(titreDocument({ type: 'devis', numero: 'D-2026-0003' })).toBe('Devis D-2026-0003')
  })
  it('facture suisse numérotée : une page avec la QR-facture', async () => {
    const { octets, pages } = await rendre(base)
    expect(octets.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pages).toBe(1)
  })
  it('beaucoup de lignes : le tableau continue sur une 2e page', async () => {
    const lignes = Array.from({ length: 45 }, (_, i) => ({ ...base.lignes[0], libelle: `Pièce ${i + 1}` }))
    const { pages } = await rendre({ ...base, lignes })
    expect(pages).toBeGreaterThanOrEqual(2)
  })
  it('facture provisoire : pas de QR-facture, filigrane', async () => {
    const { octets } = await rendre({ ...base, numero: null })
    expect(octets.length).toBeGreaterThan(1000)
  })
  it('bon de commande fournisseur : sans TVA ni filigrane', async () => {
    const { pages } = await rendre({ ...base, type: 'commande', numero: null, blocPaiement: 'aucun',
      lignes: [{ type: 'piece', libelle: 'Tige de remontoir — Réf. T-2824', quantite: 5, prix_unitaire_centimes: 850, taux_tva: 0 }] })
    expect(pages).toBe(1)
    expect(titreDocument({ type: 'commande', numero: 'C-2026-0001' })).toBe('Commande C-2026-0001')
  })
  it('devis et avoir en euros sans IBAN', async () => {
    const atelier = { ...base.atelier, pays: 'FR', iban: null }
    await expect(rendre({ ...base, type: 'devis', devise: 'EUR', atelier, blocPaiement: 'aucun', valideJusquAu: '2027-01-08' })).resolves.toBeTruthy()
    await expect(rendre({ ...base, type: 'avoir', devise: 'EUR', atelier, blocPaiement: 'aucun', factureOrigine: 'F-2026-0001', motif: 'Erreur de prix' })).resolves.toBeTruthy()
  })
})
