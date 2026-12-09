<script setup lang="ts">
// Bon de dépôt A5 (2 exemplaires sur une feuille A4 paysage : client + atelier)
// et étiquette QR à coller sur la pochette. Impression : bouton ou Ctrl+P.
import { useQuery } from '@powersync/vue'
import { ArrowLeft, Printer } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import QrCode from '../components/reparations/QrCode.vue'
import Bouton from '../components/ui/Bouton.vue'
import { urlPortail } from '../config'
import { formaterDate, formaterMontant } from '../format'
import { t } from '../i18n'
import { lireEtat, type EtatReception } from '../reparations'

const props = defineProps<{ id: string }>()
const router = useRouter()
const quoi = ref<'bon' | 'etiquette'>('bon')

const { data } = useQuery<Record<string, string | number | null>>(
  `SELECT r.numero, r.date_reception, r.date_promise, r.demande_client, r.etat_reception, r.prix_estime_centimes,
          r.public_token, r.sous_garantie, m.marque, m.modele, m.reference, m.numero_serie,
          c.prenom, c.nom, c.telephone, c.email,
          a.nom AS atelier, a.adresse, a.code_postal, a.ville, a.telephone AS atelier_tel, a.email AS atelier_email,
          a.horaires, a.mentions_legales, a.devise
     FROM reparations r
     LEFT JOIN montres m ON m.id = r.montre_id
     LEFT JOIN clients c ON c.id = r.client_id
     LEFT JOIN ateliers a ON a.id = r.atelier_id
    WHERE r.id = ?`, computed(() => [props.id]))
const r = computed(() => data.value[0] ?? null)
const etat = computed<EtatReception>(() => lireEtat(r.value?.etat_reception as string | null))
const lien = computed(() => (r.value?.public_token ? urlPortail(String(r.value.public_token)) : ''))
const CASES: (keyof EtatReception)[] = ['rayures_boite', 'rayures_verre', 'bracelet_abime', 'couronne_abimee', 'fonctionne', 'etancheite_annoncee', 'ecrin', 'papiers']
function imprimer() { window.print() }
const remarques = computed(() => CASES.filter((c) => etat.value[c]).map((c) => t(`etat.${c}`)))
</script>

<template>
  <div class="barre ecran-seulement">
    <Bouton variante="discret" @click="router.push(`/reparations/${id}`)"><ArrowLeft :size="18" aria-hidden="true" />{{ t('impression.retourDossier') }}</Bouton>
    <div class="bascule">
      <label><input v-model="quoi" type="radio" value="bon" />{{ t('impression.bon') }}</label>
      <label><input v-model="quoi" type="radio" value="etiquette" />{{ t('impression.etiquette') }}</label>
    </div>
    <Bouton @click="imprimer"><Printer :size="18" aria-hidden="true" />{{ t('impression.imprimer') }}</Bouton>
  </div>
  <p v-if="!r" class="ecran-seulement">{{ t('commun.chargement') }}</p>

  <div v-else-if="quoi === 'bon'" class="feuille">
    <article v-for="ex in ['client', 'atelier']" :key="ex" class="bon">
      <header>
        <div>
          <strong class="atelier">{{ r.atelier }}</strong>
          <div>{{ r.adresse }}</div><div>{{ r.code_postal }} {{ r.ville }}</div>
          <div>{{ r.atelier_tel }}<template v-if="r.atelier_email"> · {{ r.atelier_email }}</template></div>
        </div>
        <div class="num">
          <small>{{ t('impression.bonDepot') }} — {{ t(`impression.exemplaire.${ex}`) }}</small>
          <strong>{{ r.numero ?? t('commun.provisoire') }}</strong>
          <small>{{ t('reparations.recueLe') }} {{ formaterDate(String(r.date_reception)) }}</small>
        </div>
      </header>
      <section class="deux">
        <div><h3>{{ t('clients.client') }}</h3><div>{{ r.prenom }} {{ r.nom }}</div><div>{{ r.telephone }}</div><div>{{ r.email }}</div></div>
        <div><h3>{{ t('montres.montre') }}</h3><div>{{ r.marque }} {{ r.modele }}</div><div v-if="r.reference">{{ t('montres.reference') }} {{ r.reference }}</div><div v-if="r.numero_serie">{{ t('montres.numeroSerie') }} {{ r.numero_serie }}</div></div>
      </section>
      <section><h3>{{ t('reparations.demande') }}</h3><p>{{ r.demande_client || '—' }}</p></section>
      <section>
        <h3>{{ t('reception.etat') }}</h3>
        <p>{{ remarques.join(' · ') || '—' }}<template v-if="etat.maillons"> · {{ t('etat.maillons') }} : {{ etat.maillons }}</template></p>
        <p v-if="etat.remarques">{{ etat.remarques }}</p>
      </section>
      <section class="deux">
        <div><h3>{{ t('reception.datePromise') }}</h3><p>{{ r.date_promise ? formaterDate(String(r.date_promise)) : t('impression.surDevis') }}</p></div>
        <div><h3>{{ t('reception.prixEstime') }}</h3>
          <p>{{ r.sous_garantie ? t('impression.garantie') : r.prix_estime_centimes === null ? t('impression.surDevis') : formaterMontant(Number(r.prix_estime_centimes), String(r.devise ?? 'CHF')) }}</p></div>
      </section>
      <footer>
        <div class="suivi">
          <QrCode v-if="lien" :texte="lien" :taille="90" />
          <small>{{ t('impression.suiviEnLigne') }}</small>
        </div>
        <div class="conditions">
          <p>{{ r.mentions_legales || t('impression.conditionsDefaut') }}</p>
          <p class="signature">{{ t('impression.conditionsAcceptees') }} ____________________</p>
        </div>
      </footer>
    </article>
  </div>

  <div v-else class="etiquette">
    <QrCode v-if="lien" :texte="lien" :taille="110" />
    <div>
      <strong>{{ r.numero ?? t('commun.provisoire') }}</strong>
      <div>{{ r.nom }} {{ r.prenom }}</div>
      <div>{{ r.marque }} {{ r.modele }}</div>
      <small v-if="r.date_promise">{{ formaterDate(String(r.date_promise)) }}</small>
    </div>
  </div>
</template>

<style scoped>
.barre { display: flex; gap: 1rem; align-items: center; padding: 1rem; flex-wrap: wrap; }
.bascule { display: flex; gap: 1rem; margin-right: auto; }
.bascule label { display: flex; gap: 0.4rem; align-items: center; min-height: var(--tactile); }
.feuille { display: grid; grid-template-columns: 1fr 1fr; width: 297mm; min-height: 210mm; margin: 0 auto; background: #fff; color: #000; }
.bon { display: flex; flex-direction: column; gap: 3mm; padding: 8mm; font-size: 9.5pt; line-height: 1.3; border-right: 1px dashed #999; }
.bon:last-child { border-right: 0; }
header { display: flex; justify-content: space-between; gap: 4mm; border-bottom: 1.5px solid #000; padding-bottom: 3mm; }
.atelier { font-size: 12pt; }
.num { display: flex; flex-direction: column; align-items: flex-end; text-align: right; }
.num strong { font-size: 15pt; }
h3 { margin: 0 0 1mm; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.04em; color: #444; }
p { margin: 0; white-space: pre-wrap; }
.deux { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; }
footer { margin-top: auto; display: flex; gap: 4mm; border-top: 1px solid #000; padding-top: 3mm; }
.suivi { display: flex; flex-direction: column; align-items: center; gap: 1mm; width: 26mm; text-align: center; font-size: 7pt; }
.conditions { flex: 1; font-size: 7.5pt; display: flex; flex-direction: column; justify-content: space-between; gap: 3mm; }
.signature { font-size: 9pt; }
.etiquette { display: flex; gap: 3mm; align-items: center; width: 62mm; height: 29mm; padding: 2mm; margin: 1rem auto; background: #fff; color: #000; font-size: 8pt; line-height: 1.2; overflow: hidden; border: 1px dashed #999; }
.etiquette strong { font-size: 11pt; }
@media print {
  .ecran-seulement { display: none !important; }
  .feuille { margin: 0; }
  .etiquette { margin: 0; border: 0; }
}
</style>
<style>
@media print {
  @page { margin: 0; }
  body { background: #fff !important; }
}
</style>
