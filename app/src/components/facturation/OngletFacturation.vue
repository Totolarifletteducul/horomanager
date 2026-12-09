<script setup lang="ts">
// Onglet « Devis et facture » du dossier de réparation.
// Devis : brouillon -> envoyé -> accepté / refusé. Facture : brouillon -> émise
// (définitive). Paiements et acomptes. Avoir sur une facture émise (propriétaire).
import { useQuery } from '@powersync/vue'
import { Check, FileText, Mail, Plus, Send, X } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import {
  accepterDevis, creerDevis, creerFacture, emettreFacture, enregistrerLignes, marquerDevisEnvoye, refuserDevis, type LigneEnBase,
} from '../../actionsFacturation'
import { ErreurApi } from '../../api'
import { notifier } from '../../composables/notifications'
import { ajouterJours, lignesTravauxReels, montantAPayer, statutDevisAffiche, totaux, type LigneEdition } from '../../facturation'
import { aujourdhui, formaterDate, formaterMontant, lireMontant } from '../../format'
import { t } from '../../i18n'
import { envoyerPdf, voirPdf } from '../../pdf/actions'
import type { TypeDocument } from '../../pdf/documentPdf'
import { db } from '../../powersync/db'
import { role } from '../../session'
import Bouton from '../ui/Bouton.vue'
import Modale from '../ui/Modale.vue'
import EditeurLignes from './EditeurLignes.vue'
import ModaleAvoir from './ModaleAvoir.vue'
import Paiements, { type PaiementAffiche } from './Paiements.vue'

const props = defineProps<{ reparationId: string; clientId: string; statutReparation: string }>()
const params = computed(() => [props.reparationId])

const { data: reglages } = useQuery<{ taux_tva: number; devise: string; delai_paiement_jours: number; validite_devis_jours: number; taux_horaire_centimes: number | null }>(
  'SELECT taux_tva, devise, delai_paiement_jours, validite_devis_jours, taux_horaire_centimes FROM ateliers LIMIT 1')
const tauxTva = computed(() => Number(reglages.value[0]?.taux_tva ?? 8.1))
const devise = computed(() => reglages.value[0]?.devise ?? 'CHF')

type Doc = { id: string; numero: string | null; statut: string; total_ttc_centimes: number | null; created_at: string }
const { data: devisListe } = useQuery<Doc & { valide_jusqu_au: string | null; envoye_le: string | null; mode_reponse: string | null; notes: string | null }>(
  'SELECT id, numero, statut, total_ttc_centimes, created_at, valide_jusqu_au, envoye_le, mode_reponse, notes FROM devis WHERE reparation_id = ? ORDER BY created_at', params)
const { data: factures } = useQuery<Doc & { devise: string; echeance: string | null; emise_le: string | null; envoyee_le: string | null; notes: string | null; devis_id: string | null }>(
  'SELECT id, numero, statut, total_ttc_centimes, created_at, devise, echeance, emise_le, envoyee_le, notes, devis_id FROM factures WHERE reparation_id = ? ORDER BY created_at', params)
const { data: paiements } = useQuery<PaiementAffiche>(
  `SELECT p.id, p.mode, p.montant_centimes, p.recu_le, p.facture_id, p.note FROM paiements p
    WHERE p.reparation_id = ? OR p.facture_id IN (SELECT id FROM factures WHERE reparation_id = ?) ORDER BY p.recu_le`,
  computed(() => [props.reparationId, props.reparationId]))
const { data: avoirs } = useQuery<{ id: string; numero: string | null; facture_id: string; total_ttc_centimes: number | null; motif: string; statut: string }>(
  'SELECT id, numero, facture_id, total_ttc_centimes, motif, statut FROM avoirs WHERE facture_id IN (SELECT id FROM factures WHERE reparation_id = ?) ORDER BY created_at', params)

// ----- Document ouvert dans l'éditeur ------------------------------------
const choisi = ref<{ type: 'devis' | 'facture'; id: string } | null>(null)
const lignes = ref<LigneEdition[]>([])
const lignesAvant = ref<LigneEnBase[]>([])
const champs = ref({ date: '', notes: '' })

const devisChoisi = computed(() => (choisi.value?.type === 'devis' ? devisListe.value.find((d) => d.id === choisi.value?.id) ?? null : null))
const factureChoisie = computed(() => (choisi.value?.type === 'facture' ? factures.value.find((f) => f.id === choisi.value?.id) ?? null : null))
const modifiable = computed(() => (devisChoisi.value?.statut === 'brouillon') || (factureChoisie.value?.statut === 'brouillon'))

async function chargerLignes() {
  const c = choisi.value
  if (!c) return
  const table = c.type === 'devis' ? 'devis_lignes' : 'facture_lignes'
  const cle = c.type === 'devis' ? 'devis_id' : 'facture_id'
  lignesAvant.value = await db.getAll<LigneEnBase>(
    `SELECT id, type, prestation_id, piece_id, libelle, quantite, prix_unitaire_centimes, taux_tva, ordre FROM ${table} WHERE ${cle} = ? ORDER BY ordre`, [c.id])
  lignes.value = lignesAvant.value.map((l, i) => ({ ...l, cle: i }))
  champs.value = c.type === 'devis'
    ? { date: devisChoisi.value?.valide_jusqu_au ?? '', notes: devisChoisi.value?.notes ?? '' }
    : { date: factureChoisie.value?.echeance ?? '', notes: factureChoisie.value?.notes ?? '' }
}
watch(choisi, chargerLignes)
// Ouvre automatiquement le dernier document
watch([devisListe, factures], () => {
  if (choisi.value) return
  const f = factures.value.at(-1)
  const d = devisListe.value.at(-1)
  if (f) choisi.value = { type: 'facture', id: f.id }
  else if (d) choisi.value = { type: 'devis', id: d.id }
}, { immediate: true })

async function enregistrer(silencieux = false): Promise<boolean> {
  const c = choisi.value
  if (!c || !modifiable.value) return false
  if (lignes.value.some((l) => !l.libelle.trim())) { notifier('erreur', t('facturation.libelleManquant')); return false }
  await enregistrerLignes(c.type === 'devis' ? 'devis_lignes' : 'facture_lignes', c.id, lignesAvant.value, lignes.value)
  const h = new Date().toISOString()
  if (c.type === 'devis') await db.execute('UPDATE devis SET valide_jusqu_au = ?, notes = ?, updated_at = ? WHERE id = ?', [champs.value.date || null, champs.value.notes || null, h, c.id])
  else await db.execute('UPDATE factures SET echeance = ?, notes = ?, updated_at = ? WHERE id = ?', [champs.value.date || null, champs.value.notes || null, h, c.id])
  await chargerLignes()
  if (!silencieux) notifier('succes', t('reparations.enregistre'))
  return true
}

// ----- Devis ---------------------------------------------------------------
async function nouveauDevis() {
  // Propose les pièces déjà réservées pour cette réparation
  const pieces = await db.getAll<{ piece_id: string; designation: string; quantite: number; prix_vente_centimes: number | null }>(
    `SELECT ms.piece_id, p.designation, p.prix_vente_centimes,
            SUM(CASE ms.type WHEN 'reservation' THEN ms.quantite WHEN 'liberation' THEN -ms.quantite ELSE 0 END) AS quantite
       FROM mouvements_stock ms JOIN pieces p ON p.id = ms.piece_id WHERE ms.reparation_id = ? GROUP BY ms.piece_id`, [props.reparationId])
  const id = await creerDevis(props.reparationId, ajouterJours(aujourdhui(), reglages.value[0]?.validite_devis_jours ?? 30),
    lignesTravauxReels(pieces, 0, null, tauxTva.value, ''))
  choisi.value = { type: 'devis', id }
}
async function envoyerDevis() {
  if (!devisChoisi.value || !lignes.value.length) return notifier('erreur', t('facturation.aucuneLigne'))
  if (!(await enregistrer(true))) return
  await marquerDevisEnvoye(devisChoisi.value.id, props.reparationId)
  notifier('succes', t('devis.marqueEnvoye'))
}
const modeReponse = ref<'comptoir' | 'email' | 'telephone'>('comptoir')
async function accepter() {
  if (!devisChoisi.value) return
  await accepterDevis(devisChoisi.value.id, props.reparationId, modeReponse.value)
  notifier('succes', t('devis.accepte'))
}
const modaleRefus = ref(false)
const frais = ref('')
async function refuser() {
  if (!devisChoisi.value) return
  const c = frais.value.trim() ? lireMontant(frais.value) : null
  if (frais.value.trim() && c === null) return notifier('erreur', t('reception.erreurPrix'))
  const factureId = await refuserDevis(devisChoisi.value.id, props.reparationId, props.clientId, modeReponse.value, c, tauxTva.value, devise.value, t('devis.fraisDiagnostic'))
  modaleRefus.value = false
  frais.value = ''
  notifier('succes', t('devis.refuse'))
  if (factureId) choisi.value = { type: 'facture', id: factureId }
}

// ----- Facture -------------------------------------------------------------
const devisAccepte = computed(() => devisListe.value.find((d) => d.statut === 'accepte') ?? null)
const echeance = () => ajouterJours(aujourdhui(), reglages.value[0]?.delai_paiement_jours ?? 30)

async function factureDepuisDevis() {
  const d = devisAccepte.value
  if (!d) return
  const source = await db.getAll<LigneEnBase>('SELECT type, prestation_id, piece_id, libelle, quantite, prix_unitaire_centimes, taux_tva FROM devis_lignes WHERE devis_id = ? ORDER BY ordre', [d.id])
  const id = await creerFacture({ reparationId: props.reparationId, clientId: props.clientId, devisId: d.id, devise: devise.value, echeance: echeance() }, source)
  choisi.value = { type: 'facture', id }
}
async function factureTravauxReels() {
  const pieces = await db.getAll<{ piece_id: string; designation: string; quantite: number; prix_vente_centimes: number | null }>(
    `SELECT ms.piece_id, p.designation, p.prix_vente_centimes,
            SUM(CASE ms.type WHEN 'reservation' THEN ms.quantite WHEN 'liberation' THEN -ms.quantite ELSE 0 END) AS quantite
       FROM mouvements_stock ms JOIN pieces p ON p.id = ms.piece_id WHERE ms.reparation_id = ? GROUP BY ms.piece_id`, [props.reparationId])
  const { minutes } = await db.get<{ minutes: number }>('SELECT COALESCE(SUM(minutes), 0) AS minutes FROM temps_passes WHERE reparation_id = ?', [props.reparationId])
  const lignesReelles = lignesTravauxReels(pieces, minutes, reglages.value[0]?.taux_horaire_centimes ?? null, tauxTva.value, t('facturation.mainOeuvre'))
  if (minutes > 0 && !reglages.value[0]?.taux_horaire_centimes) notifier('info', t('facturation.sansTauxHoraire'))
  const id = await creerFacture({ reparationId: props.reparationId, clientId: props.clientId, devisId: null, devise: devise.value, echeance: echeance() }, lignesReelles)
  choisi.value = { type: 'facture', id }
}
const modaleEmission = ref(false)
async function emettre() {
  if (!factureChoisie.value || !lignes.value.length) return notifier('erreur', t('facturation.aucuneLigne'))
  if (!(await enregistrer(true))) return
  await emettreFacture(factureChoisie.value.id)
  modaleEmission.value = false
  notifier('succes', t('factures.emise'))
}

// ----- PDF et email --------------------------------------------------------
const envoiEnCours = ref(false)
async function pdf(type: TypeDocument, id: string) {
  if (modifiable.value) await enregistrer(true)
  try { await voirPdf(type, id) } catch (e) { notifier('erreur', String(e)) }
}
async function email(type: TypeDocument, id: string) {
  envoiEnCours.value = true
  try {
    const a = await envoyerPdf(type, id)
    notifier('succes', t('facturation.emailEnvoye', { email: a }))
  } catch (e) {
    notifier('erreur', e instanceof ErreurApi ? e.message : e instanceof Error && e.message === 'provisoire' ? t('facturation.pasEncoreNumero') : t('facturation.emailEchec'))
  } finally {
    envoiEnCours.value = false
  }
}

// ----- Totaux affichés -----------------------------------------------------
const totalFacture = computed(() => montantAPayer(totaux(lignes.value).ttc, factureChoisie.value?.devise ?? devise.value))
const avoirsFacture = computed(() => avoirs.value.filter((a) => a.facture_id === factureChoisie.value?.id && a.statut === 'emis'))
const totalAvoirs = computed(() => avoirsFacture.value.reduce((s, a) => s + montantAPayer(a.total_ttc_centimes ?? 0, devise.value), 0))
const paiementsFacture = computed(() => paiements.value.filter((p) => p.facture_id === factureChoisie.value?.id || p.facture_id === null))
const modaleAvoir = ref(false)
const libelleStatut = (type: 'devis' | 'facture', statut: string, valide?: string | null) =>
  type === 'devis' ? t(`devis.statuts.${statutDevisAffiche(statut, valide ?? null, aujourdhui())}`) : t(`factures.statuts.${statut}`)
</script>

<template>
  <div class="facturation">
    <aside class="documents">
      <h3>{{ t('devis.titre') }}</h3>
      <button v-for="d in devisListe" :key="d.id" type="button" class="doc" :class="{ actif: choisi?.id === d.id }" @click="choisi = { type: 'devis', id: d.id }">
        <strong>{{ d.numero ?? t('commun.provisoire') }}</strong>
        <span>{{ libelleStatut('devis', d.statut, d.valide_jusqu_au) }}</span>
      </button>
      <Bouton variante="secondaire" @click="nouveauDevis"><Plus :size="16" aria-hidden="true" />{{ t('devis.nouveau') }}</Bouton>

      <h3>{{ t('factures.titre') }}</h3>
      <button v-for="f in factures" :key="f.id" type="button" class="doc" :class="{ actif: choisi?.id === f.id }" @click="choisi = { type: 'facture', id: f.id }">
        <strong>{{ f.numero ?? (f.statut === 'emise' ? t('documents.provisoire') : t('factures.statuts.brouillon')) }}</strong>
        <span>{{ libelleStatut('facture', f.statut) }}</span>
      </button>
      <Bouton v-if="devisAccepte" variante="secondaire" @click="factureDepuisDevis"><Plus :size="16" aria-hidden="true" />{{ t('factures.depuisDevis') }}</Bouton>
      <Bouton variante="secondaire" @click="factureTravauxReels"><Plus :size="16" aria-hidden="true" />{{ t('factures.depuisTravaux') }}</Bouton>
    </aside>

    <section v-if="!choisi" class="vide"><p class="aide">{{ t('facturation.rien') }}</p></section>

    <!-- ===== Devis ===== -->
    <section v-else-if="devisChoisi" class="document">
      <header>
        <h3>{{ t('documents.devis') }} {{ devisChoisi.numero ?? t('commun.provisoire') }} — {{ libelleStatut('devis', devisChoisi.statut, devisChoisi.valide_jusqu_au) }}</h3>
        <div class="boutons">
          <Bouton variante="secondaire" @click="pdf('devis', devisChoisi.id)"><FileText :size="16" aria-hidden="true" />{{ t('facturation.pdf') }}</Bouton>
          <Bouton v-if="devisChoisi.statut !== 'brouillon'" variante="secondaire" :desactive="envoiEnCours || !devisChoisi.numero" @click="email('devis', devisChoisi.id)">
            <Mail :size="16" aria-hidden="true" />{{ t('facturation.email') }}
          </Bouton>
        </div>
      </header>
      <label class="champ court">{{ t('documents.valideJusquAu') }}<input v-model="champs.date" type="date" :disabled="!modifiable" /></label>
      <EditeurLignes v-model="lignes" :taux-tva="tauxTva" :devise="devise" :lecture-seule="!modifiable" />
      <label class="champ">{{ t('facturation.notes') }}<textarea v-model="champs.notes" rows="2" :disabled="!modifiable"></textarea></label>
      <div class="boutons">
        <template v-if="modifiable">
          <Bouton variante="secondaire" @click="enregistrer()">{{ t('commun.enregistrer') }}</Bouton>
          <Bouton @click="envoyerDevis"><Send :size="16" aria-hidden="true" />{{ t('devis.marquerEnvoye') }}</Bouton>
        </template>
        <template v-else-if="devisChoisi.statut === 'envoye'">
          <label class="champ en-ligne">{{ t('devis.reponse') }}
            <select v-model="modeReponse"><option v-for="m in ['comptoir', 'email', 'telephone']" :key="m" :value="m">{{ t(`devis.modes.${m}`) }}</option></select>
          </label>
          <Bouton @click="accepter"><Check :size="16" aria-hidden="true" />{{ t('devis.accepter') }}</Bouton>
          <Bouton variante="danger" @click="modaleRefus = true"><X :size="16" aria-hidden="true" />{{ t('devis.refuser') }}</Bouton>
        </template>
        <p v-else-if="devisChoisi.mode_reponse" class="aide">{{ t('devis.reponduPar', { mode: t(`devis.modes.${devisChoisi.mode_reponse}`) }) }}</p>
      </div>
    </section>

    <!-- ===== Facture ===== -->
    <section v-else-if="factureChoisie" class="document">
      <header>
        <h3>{{ t('documents.facture') }} {{ factureChoisie.numero ?? (factureChoisie.statut === 'emise' ? t('documents.provisoire') : '') }} — {{ libelleStatut('facture', factureChoisie.statut) }}</h3>
        <div class="boutons">
          <Bouton variante="secondaire" @click="pdf('facture', factureChoisie.id)"><FileText :size="16" aria-hidden="true" />{{ t('facturation.pdf') }}</Bouton>
          <Bouton v-if="factureChoisie.statut === 'emise'" variante="secondaire" :desactive="envoiEnCours || !factureChoisie.numero" @click="email('facture', factureChoisie.id)">
            <Mail :size="16" aria-hidden="true" />{{ t('facturation.email') }}
          </Bouton>
        </div>
      </header>
      <p v-if="factureChoisie.statut === 'emise' && !factureChoisie.numero" class="avertissement">{{ t('factures.provisoireExplication') }}</p>
      <p v-if="factureChoisie.envoyee_le" class="aide">{{ t('factures.envoyeeLe', { date: formaterDate(factureChoisie.envoyee_le) }) }}</p>
      <label class="champ court">{{ t('documents.echeance') }}<input v-model="champs.date" type="date" :disabled="!modifiable" /></label>
      <EditeurLignes v-model="lignes" :taux-tva="tauxTva" :devise="factureChoisie.devise" :lecture-seule="!modifiable" />
      <label class="champ">{{ t('facturation.notes') }}<textarea v-model="champs.notes" rows="2" :disabled="!modifiable"></textarea></label>
      <div v-if="modifiable" class="boutons">
        <Bouton variante="secondaire" @click="enregistrer()">{{ t('commun.enregistrer') }}</Bouton>
        <Bouton @click="modaleEmission = true">{{ t('factures.emettre') }}</Bouton>
      </div>

      <template v-if="factureChoisie.statut === 'emise'">
        <h4>{{ t('paiements.titre') }}</h4>
        <Paiements :facture-id="factureChoisie.id" :reparation-id="reparationId" :a-payer="totalFacture" :avoirs="totalAvoirs" :devise="factureChoisie.devise" :paiements="paiementsFacture" />
        <h4 v-if="avoirsFacture.length || role === 'proprietaire'">{{ t('avoirs.titre') }}</h4>
        <ul v-if="avoirsFacture.length">
          <li v-for="a in avoirsFacture" :key="a.id">
            <button type="button" class="lien" @click="pdf('avoir', a.id)">{{ a.numero ?? t('documents.provisoire') }}</button>
            — {{ a.motif }} — {{ formaterMontant(a.total_ttc_centimes, factureChoisie.devise) || t('commun.provisoire') }}
          </li>
        </ul>
        <Bouton v-if="role === 'proprietaire'" variante="secondaire" @click="modaleAvoir = true">{{ t('avoirs.nouveau') }}</Bouton>
      </template>
      <template v-else>
        <h4>{{ t('paiements.acomptes') }}</h4>
        <Paiements :facture-id="null" :reparation-id="reparationId" :a-payer="totalFacture" :avoirs="0" :devise="factureChoisie.devise" :paiements="paiements.filter((p) => p.facture_id === null)" />
      </template>
    </section>

    <Modale v-model:ouverte="modaleRefus" :titre="t('devis.refuser')">
      <div class="corps">
        <p>{{ t('devis.refusExplication') }}</p>
        <label class="champ">{{ t('devis.fraisDiagnostic') }}<input v-model="frais" inputmode="decimal" :placeholder="t('devis.fraisAide')" /></label>
      </div>
      <template #pied>
        <Bouton variante="secondaire" @click="modaleRefus = false">{{ t('commun.annuler') }}</Bouton>
        <Bouton variante="danger" @click="refuser">{{ t('devis.confirmerRefus') }}</Bouton>
      </template>
    </Modale>

    <Modale v-model:ouverte="modaleEmission" :titre="t('factures.emettre')">
      <p>{{ t('factures.emissionExplication', { total: formaterMontant(totalFacture, factureChoisie?.devise ?? devise) }) }}</p>
      <template #pied>
        <Bouton variante="secondaire" @click="modaleEmission = false">{{ t('commun.annuler') }}</Bouton>
        <Bouton @click="emettre">{{ t('factures.confirmerEmission') }}</Bouton>
      </template>
    </Modale>

    <ModaleAvoir v-if="factureChoisie" v-model:ouverte="modaleAvoir" :facture-id="factureChoisie.id" :devise="factureChoisie.devise" :taux-tva="tauxTva" />
  </div>
</template>

<style scoped>
.facturation { display: grid; grid-template-columns: 220px 1fr; gap: 1.2rem; align-items: start; }
@media (max-width: 800px) { .facturation { grid-template-columns: 1fr; } }
.documents { display: flex; flex-direction: column; gap: 0.4rem; }
.documents h3 { margin: 0.6rem 0 0.2rem; font-size: 0.95rem; }
.doc { display: flex; flex-direction: column; align-items: flex-start; gap: 0.1rem; min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); color: var(--texte); cursor: pointer; text-align: left; }
.doc.actif { border-color: var(--accent); background: var(--accent-doux); }
.doc span { font-size: 0.85rem; opacity: 0.8; }
.document { display: flex; flex-direction: column; gap: 0.8rem; }
.document header { display: flex; justify-content: space-between; align-items: center; gap: 0.6rem; flex-wrap: wrap; }
.document h3 { margin: 0; }
h4 { margin: 0.8rem 0 0; }
.boutons { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: flex-end; }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
.champ.court { max-width: 14rem; }
.champ.en-ligne { flex-direction: row; align-items: center; gap: 0.5rem; }
input, select, textarea { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font: inherit; font-weight: 400; }
.avertissement { margin: 0; padding: 0.6rem 0.9rem; border-left: 4px solid var(--erreur, #c0392b); background: var(--surface); }
.lien { border: 0; background: none; color: var(--accent); text-decoration: underline; cursor: pointer; padding: 0; font: inherit; }
.corps { display: flex; flex-direction: column; gap: 0.8rem; }
</style>
