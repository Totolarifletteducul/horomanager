<script setup lang="ts">
// Devis, factures, avoirs de l'atelier ; impayés ; export CSV pour la comptabilité.
import { useQuery } from '@powersync/vue'
import { Download } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import Bouton from '../components/ui/Bouton.vue'
import TableauTriable from '../components/ui/TableauTriable.vue'
import { csv, etatPaiement, montantAPayer, montantCsv, resteAPayer, statutDevisAffiche } from '../facturation'
import { aujourdhui, formaterDate, formaterMontant } from '../format'
import { t } from '../i18n'
import { voirPdf } from '../pdf/actions'
import { role } from '../session'

const router = useRouter()
const onglet = ref<'factures' | 'impayes' | 'devis' | 'avoirs'>('factures')
const annee = ref(String(new Date().getFullYear()))
const mois = ref('')

// Paiements d'une facture = les siens + les acomptes de sa réparation ; avoirs émis déduits.
const { data: factures } = useQuery<{
  id: string; numero: string | null; statut: string; emise_le: string | null; echeance: string | null; devise: string
  total_ht_centimes: number | null; total_tva_centimes: number | null; total_ttc_centimes: number | null
  reparation_id: string | null; client: string; paye: number; avoirs: number; envoyee_le: string | null
}>(`
  SELECT f.id, f.numero, f.statut, f.emise_le, f.echeance, f.devise, f.total_ht_centimes, f.total_tva_centimes, f.total_ttc_centimes,
         f.reparation_id, f.envoyee_le, TRIM(COALESCE(c.prenom, '') || ' ' || COALESCE(c.nom, '')) AS client,
         COALESCE((SELECT SUM(p.montant_centimes) FROM paiements p
                    WHERE p.facture_id = f.id OR (p.facture_id IS NULL AND p.reparation_id IS NOT NULL AND p.reparation_id = f.reparation_id)), 0) AS paye,
         COALESCE((SELECT SUM(v.total_ttc_centimes) FROM avoirs v WHERE v.facture_id = f.id AND v.statut = 'emis'), 0) AS avoirs
    FROM factures f LEFT JOIN clients c ON c.id = f.client_id
   ORDER BY COALESCE(f.emise_le, f.created_at) DESC`)
const { data: devis } = useQuery<{ id: string; numero: string | null; statut: string; valide_jusqu_au: string | null; envoye_le: string | null; total_ttc_centimes: number | null; reparation_id: string; client: string }>(`
  SELECT d.id, d.numero, d.statut, d.valide_jusqu_au, d.envoye_le, d.total_ttc_centimes, d.reparation_id,
         TRIM(COALESCE(c.prenom, '') || ' ' || COALESCE(c.nom, '')) AS client
    FROM devis d JOIN reparations r ON r.id = d.reparation_id LEFT JOIN clients c ON c.id = r.client_id
   ORDER BY d.created_at DESC`)
const { data: avoirs } = useQuery<{ id: string; numero: string | null; statut: string; emis_le: string | null; motif: string; total_ttc_centimes: number | null; facture: string | null; devise: string }>(`
  SELECT v.id, v.numero, v.statut, v.emis_le, v.motif, v.total_ttc_centimes, f.numero AS facture, f.devise
    FROM avoirs v JOIN factures f ON f.id = v.facture_id ORDER BY v.created_at DESC`)

const dansPeriode = (iso: string | null) => !!iso && iso.startsWith(annee.value) && (!mois.value || iso.slice(5, 7) === mois.value)

const lignesFactures = computed(() => factures.value
  .filter((f) => f.statut === 'emise' && dansPeriode(f.emise_le))
  .map((f) => {
    const aPayer = montantAPayer(f.total_ttc_centimes ?? 0, f.devise)
    const avoirsCh = montantAPayer(f.avoirs, f.devise)
    return { ...f, numero: f.numero ?? t('documents.provisoire'), a_payer: aPayer, reste: resteAPayer(aPayer, f.paye, avoirsCh),
      etat: etatPaiement(aPayer - avoirsCh, f.paye), en_retard: !!f.echeance && f.echeance < aujourdhui() }
  }))
const impayes = computed(() => factures.value
  .filter((f) => f.statut === 'emise')
  .map((f) => {
    const aPayer = montantAPayer(f.total_ttc_centimes ?? 0, f.devise)
    return { ...f, numero: f.numero ?? t('documents.provisoire'), a_payer: aPayer, reste: resteAPayer(aPayer, f.paye, montantAPayer(f.avoirs, f.devise)),
      en_retard: !!f.echeance && f.echeance < aujourdhui() }
  })
  .filter((f) => f.reste > 0)
  .sort((a, b) => (a.echeance ?? '').localeCompare(b.echeance ?? '')))
const totalImpayes = computed(() => impayes.value.reduce((s, f) => s + f.reste, 0))
const lignesDevis = computed(() => devis.value.map((d) => ({ ...d, numero: d.numero ?? t('commun.provisoire'), statut_affiche: statutDevisAffiche(d.statut, d.valide_jusqu_au, aujourdhui()) })))

const colFactures = [
  { cle: 'numero', titre: t('reparations.numero') }, { cle: 'emise_le', titre: t('documents.date') }, { cle: 'client', titre: t('clients.client') },
  { cle: 'a_payer', titre: t('documents.totalTtc'), alignement: 'droite' as const }, { cle: 'reste', titre: t('documents.resteAPayer'), alignement: 'droite' as const },
  { cle: 'etat', titre: t('paiements.titre') },
]
const colImpayes = [
  { cle: 'numero', titre: t('reparations.numero') }, { cle: 'client', titre: t('clients.client') }, { cle: 'echeance', titre: t('documents.echeance') },
  { cle: 'reste', titre: t('documents.resteAPayer'), alignement: 'droite' as const }, { cle: 'envoyee_le', titre: t('factures.envoyee') },
]
const colDevis = [
  { cle: 'numero', titre: t('reparations.numero') }, { cle: 'client', titre: t('clients.client') }, { cle: 'statut_affiche', titre: t('reparations.statut') },
  { cle: 'valide_jusqu_au', titre: t('documents.valideJusquAu') }, { cle: 'total_ttc_centimes', titre: t('documents.totalTtc'), alignement: 'droite' as const },
]
const colAvoirs = [
  { cle: 'numero', titre: t('reparations.numero') }, { cle: 'emis_le', titre: t('documents.date') }, { cle: 'facture', titre: t('documents.facture') },
  { cle: 'motif', titre: t('documents.motif') }, { cle: 'total_ttc_centimes', titre: t('documents.total'), alignement: 'droite' as const },
]

function ouvrirReparation(id: string | null) { if (id) router.push(`/reparations/${id}`) }

function telechargerCsv(nom: string, contenu: string) {
  const url = URL.createObjectURL(new Blob([contenu], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nom
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
const periode = computed(() => `${annee.value}${mois.value ? `-${mois.value}` : ''}`)
function exporterFactures() {
  const lignes = lignesFactures.value.map((f) => [f.numero, f.emise_le?.slice(0, 10), f.client, f.devise, montantCsv(f.total_ht_centimes), montantCsv(f.total_tva_centimes),
    montantCsv(f.total_ttc_centimes), montantCsv(f.a_payer), montantCsv(f.paye), montantCsv(f.avoirs), montantCsv(f.reste), f.echeance])
  const avoirsLignes = avoirs.value.filter((v) => v.statut === 'emis' && dansPeriode(v.emis_le)).map((v) => [v.numero, v.emis_le?.slice(0, 10), `${t('documents.avoir')} / ${v.facture ?? ''}`, v.devise,
    '', '', montantCsv(-(v.total_ttc_centimes ?? 0)), '', '', '', '', ''])
  telechargerCsv(`factures-${periode.value}.csv`, csv(
    ['numero', 'date', 'client', 'devise', 'total_ht', 'total_tva', 'total_ttc', 'a_payer_arrondi', 'paye', 'avoirs', 'reste', 'echeance'],
    [...lignes, ...avoirsLignes]))
}
</script>

<template>
  <h1>{{ t('menu.devisFactures') }}</h1>
  <nav class="onglets" role="tablist">
    <button v-for="o in (['factures', 'impayes', 'devis', 'avoirs'] as const)" :key="o" role="tab" :aria-selected="onglet === o" :class="{ actif: onglet === o }" @click="onglet = o">
      {{ t(`facturation.listes.${o}`) }}<span v-if="o === 'impayes' && impayes.length" class="pastille">{{ impayes.length }}</span>
    </button>
  </nav>

  <template v-if="onglet === 'factures'">
    <div class="filtres">
      <label>{{ t('facturation.annee') }}<input v-model="annee" inputmode="numeric" maxlength="4" class="annee" /></label>
      <label>{{ t('facturation.mois') }}
        <select v-model="mois"><option value="">{{ t('facturation.toutLAnnee') }}</option><option v-for="m in 12" :key="m" :value="String(m).padStart(2, '0')">{{ String(m).padStart(2, '0') }}</option></select>
      </label>
      <Bouton v-if="role !== 'comptoir'" variante="secondaire" @click="exporterFactures"><Download :size="16" aria-hidden="true" />{{ t('facturation.exportCsv') }}</Bouton>
    </div>
    <TableauTriable :colonnes="colFactures" :lignes="lignesFactures" @choisir="(f) => ouvrirReparation(f.reparation_id)">
      <template #cellule-emise_le="{ ligne }">{{ formaterDate(ligne.emise_le) }}</template>
      <template #cellule-a_payer="{ ligne }">{{ formaterMontant(ligne.a_payer, ligne.devise) }}</template>
      <template #cellule-reste="{ ligne }">{{ formaterMontant(ligne.reste, ligne.devise) }}</template>
      <template #cellule-etat="{ ligne }"><span :class="['etat', ligne.etat]">{{ t(`paiements.etat.${ligne.etat}`) }}</span></template>
    </TableauTriable>
  </template>

  <template v-else-if="onglet === 'impayes'">
    <p class="total">{{ t('facturation.totalImpayes') }} : <strong>{{ formaterMontant(totalImpayes) }}</strong></p>
    <TableauTriable :colonnes="colImpayes" :lignes="impayes" @choisir="(f) => ouvrirReparation(f.reparation_id)">
      <template #cellule-echeance="{ ligne }"><span :class="{ retard: ligne.en_retard }">{{ formaterDate(ligne.echeance) }}</span></template>
      <template #cellule-reste="{ ligne }">{{ formaterMontant(ligne.reste, ligne.devise) }}</template>
      <template #cellule-envoyee_le="{ ligne }">{{ ligne.envoyee_le ? formaterDate(ligne.envoyee_le) : '—' }}</template>
    </TableauTriable>
  </template>

  <TableauTriable v-else-if="onglet === 'devis'" :colonnes="colDevis" :lignes="lignesDevis" @choisir="(d) => ouvrirReparation(d.reparation_id)">
    <template #cellule-statut_affiche="{ ligne }">{{ t(`devis.statuts.${ligne.statut_affiche}`) }}</template>
    <template #cellule-valide_jusqu_au="{ ligne }">{{ formaterDate(ligne.valide_jusqu_au) }}</template>
    <template #cellule-total_ttc_centimes="{ ligne }">{{ ligne.total_ttc_centimes === null ? '—' : formaterMontant(ligne.total_ttc_centimes) }}</template>
  </TableauTriable>

  <TableauTriable v-else :colonnes="colAvoirs" :lignes="avoirs" @choisir="(v) => voirPdf('avoir', v.id)">
    <template #cellule-numero="{ ligne }">{{ ligne.numero ?? t('documents.provisoire') }}</template>
    <template #cellule-emis_le="{ ligne }">{{ formaterDate(ligne.emis_le) }}</template>
    <template #cellule-total_ttc_centimes="{ ligne }">{{ ligne.total_ttc_centimes === null ? '—' : formaterMontant(ligne.total_ttc_centimes, ligne.devise) }}</template>
  </TableauTriable>
</template>

<style scoped>
.onglets { display: flex; gap: 0.25rem; border-bottom: 1px solid var(--bord); margin-bottom: 1rem; overflow-x: auto; }
.onglets button { min-height: var(--tactile); padding: 0 1rem; border: 0; border-bottom: 3px solid transparent; background: none; color: var(--texte); cursor: pointer; white-space: nowrap; }
.onglets button.actif { border-bottom-color: var(--accent); font-weight: 650; }
.pastille { margin-left: 0.4rem; padding: 0 0.45rem; border-radius: 999px; background: var(--erreur, #c0392b); color: #fff; font-size: 0.8rem; }
.filtres { display: flex; gap: 0.8rem; align-items: flex-end; flex-wrap: wrap; margin-bottom: 1rem; }
.filtres label { display: flex; flex-direction: column; gap: 0.25rem; font-weight: 550; }
input, select { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font-weight: 400; }
.annee { width: 6rem; }
.total { font-size: 1.1rem; }
.retard, .etat.non_payee, .etat.partielle { color: var(--erreur, #c0392b); font-weight: 600; }
.etat.payee { color: var(--succes); }
</style>
