// =====================================================================
// Mise en page d'un devis, d'une facture ou d'un avoir (PDFKit).
// Une seule mise en page pour tous les pays ; seul le bloc de paiement
// change : QR-facture en Suisse/Liechtenstein, QR SEPA (EPC) en zone euro.
// Le dessin est séparé de la création du fichier : testé sous Node
// (tests/pdf.test.ts), utilisé dans le navigateur (pdf/navigateur.ts).
// Police : Helvetica standard (accents français, allemands, italiens).
// =====================================================================
import { formaterIban, htLigne, montantAPayer, totaux, tvaParTaux, type BlocPaiement, type Ligne } from '../facturation'
import { t } from '../i18n'

export type TypeDocument = 'devis' | 'facture' | 'avoir' | 'commande'

export interface DonneesDocument {
  type: TypeDocument
  numero: string | null              // null tant que le serveur ne l'a pas attribué
  date: string                       // ISO
  echeance?: string | null           // facture
  valideJusquAu?: string | null      // devis
  factureOrigine?: string | null     // avoir : numéro de la facture corrigée
  motif?: string | null              // avoir
  devise: string
  atelier: { nom: string; adresse?: string | null; code_postal?: string | null; ville?: string | null; pays: string
             telephone?: string | null; email?: string | null; site_web?: string | null; numero_tva?: string | null
             iban?: string | null; mentions_legales?: string | null }
  client: { nom: string; adresse?: string | null; code_postal?: string | null; ville?: string | null; pays?: string | null }
  reference?: string | null          // « Réparation R-2026-0142 — Omega Seamaster, n° 12345 »
  lignes: Ligne[]
  dejaPaye?: number                  // acomptes et paiements (facture)
  notes?: string | null
  blocPaiement: BlocPaiement
  qrEpcPng?: string | null           // image du QR SEPA (data URL), préparée à part
}

/** Ce que le dessin utilise de PDFKit (le vrai objet sous Node ou dans le navigateur). */
type Doc = PDFKit.PDFDocument
type Ctor = new (data: unknown, options?: unknown) => { attachTo: (doc: Doc) => void }

const MM = 72 / 25.4
const GAUCHE = 20 * MM
const LARGEUR = 595.28 - 40 * MM

function montant(centimes: number, devise: string): string {
  const v = (Math.abs(centimes) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, devise === 'CHF' ? '’' : ' ')
  return `${centimes < 0 ? '-' : ''}${v}`
}

function date(iso: string | null | undefined): string {
  if (!iso) return ''
  const [a, m, j] = iso.slice(0, 10).split('-')
  return `${j}.${m}.${a}`
}

function quantite(q: number): string {
  return Number.isInteger(q) ? String(q) : q.toFixed(2).replace(/0$/, '')
}

export function titreDocument(d: Pick<DonneesDocument, 'type' | 'numero'>): string {
  return `${t(`documents.${d.type}`)} ${d.numero ?? t('documents.provisoire')}`
}

export function dessinerDocument(doc: Doc, d: DonneesDocument, SwissQRBill?: Ctor): void {
  const tot = totaux(d.lignes)
  const aPayer = montantAPayer(tot.ttc, d.devise)
  const provisoire = d.numero === null

  // ----- En-tête : atelier à gauche, document à droite -----------------
  doc.font('Helvetica-Bold').fontSize(14).text(d.atelier.nom, GAUCHE, 20 * MM, { width: LARGEUR / 2 })
  doc.font('Helvetica').fontSize(9)
  for (const l of [d.atelier.adresse, [d.atelier.code_postal, d.atelier.ville].filter(Boolean).join(' '),
    d.atelier.telephone, d.atelier.email, d.atelier.site_web]) if (l) doc.text(l, { width: LARGEUR / 2 })
  if (d.atelier.numero_tva) doc.text(`${t('documents.numeroTva')} ${d.atelier.numero_tva}`, { width: LARGEUR / 2 })
  const finEntete = doc.y

  // Adresse du client (place d'une fenêtre d'enveloppe à droite)
  const xClient = GAUCHE + LARGEUR * 0.55
  doc.font('Helvetica').fontSize(10).text(d.client.nom, xClient, 45 * MM, { width: LARGEUR * 0.45 })
  for (const l of [d.client.adresse, [d.client.code_postal, d.client.ville].filter(Boolean).join(' '),
    d.client.pays && d.client.pays !== d.atelier.pays ? d.client.pays : null]) if (l) doc.text(l, { width: LARGEUR * 0.45 })

  // ----- Titre et dates -------------------------------------------------
  let y = Math.max(finEntete, doc.y, 75 * MM) + 8 * MM
  doc.font('Helvetica-Bold').fontSize(16).text(titreDocument(d), GAUCHE, y)
  doc.font('Helvetica').fontSize(9)
  const infos: string[] = [`${t('documents.date')} : ${date(d.date)}`]
  if (d.type === 'facture' && d.echeance) infos.push(`${t('documents.echeance')} : ${date(d.echeance)}`)
  if (d.type === 'devis' && d.valideJusquAu) infos.push(`${t('documents.valideJusquAu')} : ${date(d.valideJusquAu)}`)
  if (d.type === 'avoir' && d.factureOrigine) infos.push(`${t('documents.surFacture')} ${d.factureOrigine}`)
  doc.text(infos.join('    '))
  if (d.reference) doc.text(d.reference)
  if (d.type === 'avoir' && d.motif) doc.text(`${t('documents.motif')} : ${d.motif}`)

  // ----- Tableau des lignes --------------------------------------------
  const col = { libelle: GAUCHE, qte: GAUCHE + LARGEUR * 0.56, pu: GAUCHE + LARGEUR * 0.64, tva: GAUCHE + LARGEUR * 0.78, total: GAUCHE + LARGEUR * 0.86 }
  const larg = { libelle: LARGEUR * 0.54, qte: LARGEUR * 0.07, pu: LARGEUR * 0.13, tva: LARGEUR * 0.07, total: LARGEUR * 0.14 }
  y = doc.y + 6 * MM
  const entete = () => {
    doc.font('Helvetica-Bold').fontSize(8.5)
    doc.text(t('documents.designation'), col.libelle, y, { width: larg.libelle })
    doc.text(t('documents.quantite'), col.qte, y, { width: larg.qte, align: 'right' })
    doc.text(`${t('documents.prixUnitaire')} ${d.devise}`, col.pu, y, { width: larg.pu, align: 'right' })
    doc.text(d.type === 'commande' ? '' : t('documents.tva'), col.tva, y, { width: larg.tva, align: 'right' })
    doc.text(`${t('documents.total')} ${d.devise}`, col.total, y, { width: larg.total, align: 'right' })
    y += 4.5 * MM
    doc.moveTo(GAUCHE, y - 1.5 * MM).lineTo(GAUCHE + LARGEUR, y - 1.5 * MM).lineWidth(0.6).stroke()
  }
  entete()
  doc.font('Helvetica').fontSize(9)
  for (const l of d.lignes) {
    const h = doc.heightOfString(l.libelle, { width: larg.libelle })
    if (y + h > doc.page.height - 25 * MM) {
      doc.addPage()
      y = 20 * MM
      entete()
      doc.font('Helvetica').fontSize(9)
    }
    const ht = htLigne(l)
    doc.text(l.libelle, col.libelle, y, { width: larg.libelle })
    doc.text(quantite(l.quantite), col.qte, y, { width: larg.qte, align: 'right' })
    doc.text(montant(l.prix_unitaire_centimes, d.devise), col.pu, y, { width: larg.pu, align: 'right' })
    doc.text(d.type === 'commande' ? '' : `${l.taux_tva}%`, col.tva, y, { width: larg.tva, align: 'right' })
    doc.text(montant(ht, d.devise), col.total, y, { width: larg.total, align: 'right' })
    y += Math.max(h, 10) + 2 * MM
  }
  doc.moveTo(GAUCHE, y).lineTo(GAUCHE + LARGEUR, y).lineWidth(0.6).stroke()
  y += 3 * MM

  // ----- Totaux ----------------------------------------------------------
  const xLib = GAUCHE + LARGEUR * 0.5
  const ligneTotal = (libelle: string, valeur: string, gras = false) => {
    doc.font(gras ? 'Helvetica-Bold' : 'Helvetica').fontSize(gras ? 10.5 : 9)
    doc.text(libelle, xLib, y, { width: LARGEUR * 0.34 })
    doc.text(valeur, col.total, y, { width: larg.total, align: 'right' })
    y += (gras ? 6 : 5) * MM
  }
  if (d.type === 'commande') {
    if (tot.ht > 0) ligneTotal(`${t('documents.totalIndicatif')} ${d.devise}`, montant(tot.ht, d.devise), true)
  } else {
  ligneTotal(t('documents.totalHt'), montant(tot.ht, d.devise))
  for (const v of tvaParTaux(d.lignes)) ligneTotal(t('documents.tvaSur', { taux: v.taux, base: montant(v.base, d.devise) }), montant(v.tva, d.devise))
  if (aPayer !== tot.ttc) ligneTotal(t('documents.arrondi'), montant(aPayer - tot.ttc, d.devise))
  ligneTotal(`${d.type === 'avoir' ? t('documents.totalAvoir') : t('documents.totalTtc')} ${d.devise}`, montant(aPayer, d.devise), true)
  }
  const reste = aPayer - (d.dejaPaye ?? 0)
  if (d.type === 'facture' && d.dejaPaye) {
    ligneTotal(t('documents.dejaPaye'), montant(-d.dejaPaye, d.devise))
    ligneTotal(`${t('documents.resteAPayer')} ${d.devise}`, montant(Math.max(0, reste), d.devise), true)
  }

  // ----- Notes et mentions ---------------------------------------------
  doc.font('Helvetica').fontSize(8.5)
  y += 3 * MM
  if (d.notes) { doc.text(d.notes, GAUCHE, y, { width: LARGEUR }); y = doc.y + 3 * MM }
  if (d.type === 'devis') { doc.text(t('documents.devisAccord'), GAUCHE, y, { width: LARGEUR }); y = doc.y + 3 * MM }
  if (d.type === 'facture' && d.blocPaiement === 'aucun' && d.atelier.iban) {
    doc.text(`${t('documents.paiementVirement')} ${formaterIban(d.atelier.iban)}`, GAUCHE, y, { width: LARGEUR }); y = doc.y + 3 * MM
  }
  if (d.atelier.mentions_legales) doc.fillColor('#555').text(d.atelier.mentions_legales, GAUCHE, y, { width: LARGEUR }).fillColor('#000')

  // ----- Bloc de paiement (factures à payer, numérotées) -----------------
  const payable = d.type === 'facture' && reste > 0
  if (payable && d.blocPaiement === 'epc' && d.qrEpcPng && !provisoire) {
    const yq = Math.max(doc.y + 6 * MM, doc.page.height - 60 * MM)
    if (yq + 40 * MM > doc.page.height) doc.addPage()
    const yy = Math.min(yq, doc.page.height - 50 * MM)
    doc.image(d.qrEpcPng, GAUCHE, yy, { width: 32 * MM })
    doc.font('Helvetica-Bold').fontSize(9).text(t('documents.payerParQr'), GAUCHE + 36 * MM, yy)
    doc.font('Helvetica').fontSize(8.5).text(`${t('documents.iban')} ${formaterIban(d.atelier.iban ?? '')}`)
      .text(`${t('documents.montant')} ${montant(reste, d.devise)} ${d.devise}`)
      .text(`${t('documents.communication')} ${titreDocument(d)}`)
  }
  if (payable && d.blocPaiement === 'qr_facture' && SwissQRBill && !provisoire) {
    const a = d.atelier
    const qr = new SwissQRBill({
      currency: d.devise,
      amount: reste / 100,
      creditor: { name: a.nom, address: a.adresse ?? '', zip: a.code_postal ?? '', city: a.ville ?? '', country: a.pays, account: a.iban ?? '' },
      ...(d.client.adresse && d.client.code_postal && d.client.ville
        ? { debtor: { name: d.client.nom, address: d.client.adresse, zip: d.client.code_postal, city: d.client.ville, country: d.client.pays ?? a.pays } }
        : {}),
      message: titreDocument(d),
    }, { language: 'FR' })
    qr.attachTo(doc)
  }

  // ----- Filigrane PROVISOIRE ------------------------------------------
  if (provisoire && d.type !== 'devis' && d.type !== 'commande') {
    const pages = doc.bufferedPageRange()
    for (let i = pages.start; i < pages.start + pages.count; i++) {
      doc.switchToPage(i)
      doc.save().rotate(-35, { origin: [297, 421] }).fillColor('#c0392b').opacity(0.18).font('Helvetica-Bold').fontSize(80)
        .text(t('documents.provisoireFiligrane'), -100, 385, { width: 795, align: 'center', lineBreak: false })
      doc.restore()
    }
  }
}
