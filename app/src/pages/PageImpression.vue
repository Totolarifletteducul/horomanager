<script setup lang="ts">
// Bon de dépôt A5 (2 exemplaires sur une feuille A4 paysage : client + atelier)
// et étiquette QR à coller sur la pochette. Impression : bouton ou Ctrl+P.
import { useQuery } from '@powersync/vue'
import { ArrowLeft, Printer } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import VignettePhoto from '../components/photos/VignettePhoto.vue'
import QrCode from '../components/reparations/QrCode.vue'
import Bouton from '../components/ui/Bouton.vue'
import { urlPortail } from '../config'
import { formaterDate, formaterMontant } from '../format'
import { t } from '../i18n'
import { construireGrille, ecart24h, POSITIONS, profilsAtelier, synthese, toleranceHeure, verdictReserve, verdicts } from '../mesures'
import { lireEtat, type EtatReception } from '../reparations'

const props = defineProps<{ id: string }>()
const router = useRouter()
const route = useRoute()
const quoi = ref<'bon' | 'etiquette' | 'restitution'>(route.query.quoi === 'restitution' ? 'restitution' : 'bon')

const { data } = useQuery<Record<string, string | number | null>>(
  `SELECT r.numero, r.date_reception, r.date_promise, r.demande_client, r.etat_reception, r.prix_estime_centimes,
          r.public_token, r.sous_garantie, m.marque, m.modele, m.reference, m.numero_serie,
          c.prenom, c.nom, c.telephone, c.email,
          a.nom AS atelier, a.adresse, a.code_postal, a.ville, a.telephone AS atelier_tel, a.email AS atelier_email,
          a.horaires, a.mentions_legales, a.devise, a.profils_tolerance,
          r.diagnostic, r.fin_garantie, r.garantie_mois, r.date_rendue, r.profil_tolerance,
          r.client_voit_mesures, r.client_voit_etancheite, r.client_voit_reserve, r.reserve_apres_h, m.reserve_marche_h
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
const { data: photosReception } = useQuery<{ id: string; cle_s3: string }>(
  "SELECT id, cle_s3 FROM photos WHERE reparation_id = ? AND type = 'reception' ORDER BY created_at LIMIT 4", computed(() => [props.id]))
// Bon de restitution : mesures, étanchéité et réserve seulement si l'atelier a
// choisi de les donner au client pour cette réparation (onglet Mesures).
type LigneMesure = { position: string; marche_s_j: number | null; amplitude_deg: number | null; defaut_repere_ms: number | null; mesure_le: string; heure: number | null }
const { data: mesures } = useQuery<LigneMesure>(
  "SELECT position, marche_s_j, amplitude_deg, defaut_repere_ms, mesure_le, heure FROM mesures_reglage WHERE reparation_id = ? AND moment = 'apres'", computed(() => [props.id]))
const voit = computed(() => ({ mesures: !!r.value?.client_voit_mesures, etancheite: !!r.value?.client_voit_etancheite, reserve: !!r.value?.client_voit_reserve }))
const { data: tests } = useQuery<{ pression_bar: number; resultat: string; teste_le: string }>(
  'SELECT pression_bar, resultat, teste_le FROM tests_etancheite WHERE reparation_id = ? ORDER BY teste_le DESC LIMIT 1', computed(() => [props.id]))
const grilleApres = computed(() => construireGrille(mesures.value.filter((m) => !m.heure)))
const grilleApres24 = computed(() => construireGrille(mesures.value.filter((m) => m.heure === 24)))
const syntheseApres = computed(() => synthese(grilleApres.value))
const syntheseApres24 = computed(() => synthese(grilleApres24.value))
const tolerance = computed(() => {
  const p = profilsAtelier(r.value?.profils_tolerance as string | null)
  return p[String(r.value?.profil_tolerance ?? 'standard')] ?? p.standard
})
const verdictApres = computed(() => verdicts(syntheseApres.value, tolerance.value))
const verdictApres24 = computed(() => verdicts(syntheseApres24.value, toleranceHeure(tolerance.value, 24)))
const ecartApres = computed(() => ecart24h(grilleApres.value, grilleApres24.value, tolerance.value))
const reserve = computed(() => {
  const mesuree = r.value?.reserve_apres_h === null || r.value?.reserve_apres_h === undefined ? null : Number(r.value.reserve_apres_h)
  const annoncee = r.value?.reserve_marche_h === null || r.value?.reserve_marche_h === undefined ? null : Number(r.value.reserve_marche_h)
  return { mesuree, annoncee, ...verdictReserve(mesuree, annoncee, tolerance.value.reserve_min_pct) }
})
const signe = (x: number | null) => (x === null ? '—' : x > 0 ? `+${x}` : String(x))
const remarques = computed(() => CASES.filter((c) => etat.value[c]).map((c) => t(`etat.${c}`)))
</script>

<template>
  <div class="barre ecran-seulement">
    <Bouton variante="discret" @click="router.push(`/reparations/${id}`)"><ArrowLeft :size="18" aria-hidden="true" />{{ t('impression.retourDossier') }}</Bouton>
    <div class="bascule">
      <label><input v-model="quoi" type="radio" value="bon" />{{ t('impression.bon') }}</label>
      <label><input v-model="quoi" type="radio" value="etiquette" />{{ t('impression.etiquette') }}</label>
      <label><input v-model="quoi" type="radio" value="restitution" />{{ t('impression.restitution') }}</label>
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
        <div v-if="photosReception.length" class="photos-bon">
          <VignettePhoto v-for="ph in photosReception" :key="ph.id" :id="ph.id" :cle="ph.cle_s3" />
        </div>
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

  <article v-else-if="quoi === 'restitution'" class="restitution">
    <header>
      <div>
        <strong class="atelier">{{ r.atelier }}</strong>
        <div>{{ r.adresse }}</div><div>{{ r.code_postal }} {{ r.ville }}</div><div>{{ r.atelier_tel }}</div>
      </div>
      <div class="num">
        <small>{{ t('impression.restitution') }}</small>
        <strong>{{ r.numero ?? t('commun.provisoire') }}</strong>
        <small>{{ formaterDate(String(r.date_rendue ?? new Date().toISOString())) }}</small>
      </div>
    </header>
    <section class="deux">
      <div><h3>{{ t('clients.client') }}</h3><div>{{ r.prenom }} {{ r.nom }}</div><div>{{ r.telephone }}</div></div>
      <div><h3>{{ t('montres.montre') }}</h3><div>{{ r.marque }} {{ r.modele }}</div><div v-if="r.numero_serie">{{ t('montres.numeroSerie') }} {{ r.numero_serie }}</div></div>
    </section>
    <section v-if="r.diagnostic"><h3>{{ t('impression.travaux') }}</h3><p>{{ r.diagnostic }}</p></section>
    <section v-if="voit.mesures && syntheseApres.nbPositions">
      <h3>{{ t('impression.mesuresApres') }}</h3>
      <table class="mesures">
        <thead><tr><th></th><th v-for="p in POSITIONS" :key="p">{{ p }}</th></tr></thead>
        <tbody>
          <tr><th>{{ t('mesures.marche') }}</th><td v-for="p in POSITIONS" :key="p">{{ signe(grilleApres[p].marche) }}</td></tr>
          <tr><th>{{ t('mesures.amplitude') }}</th><td v-for="p in POSITIONS" :key="p">{{ grilleApres[p].amplitude ?? '—' }}</td></tr>
          <tr><th>{{ t('mesures.repere') }}</th><td v-for="p in POSITIONS" :key="p">{{ grilleApres[p].repere ?? '—' }}</td></tr>
        </tbody>
      </table>
      <p>{{ t('mesures.marcheMoyenne') }} : <strong>{{ signe(syntheseApres.marcheMoyenne) }} s/j</strong>
        {{ verdictApres.marcheMoyenne === 'ok' ? '✔' : '' }} · {{ t('mesures.ecartMax') }} : {{ syntheseApres.ecartMax ?? '—' }} s/j
        · {{ t('mesures.amplitudePendu') }} : {{ syntheseApres.amplitudePendu ?? '—' }}°</p>
      <p v-if="syntheseApres24.nbPositions">{{ t('impression.apres24h') }} : {{ t('mesures.marcheMoyenne') }} <strong>{{ signe(syntheseApres24.marcheMoyenne) }} s/j</strong>
        {{ verdictApres24.marcheMoyenne === 'ok' ? '✔' : '' }} · {{ t('mesures.amplitudePendu') }} : {{ syntheseApres24.amplitudePendu ?? '—' }}°
        <template v-if="ecartApres.variationMarche !== null"> · {{ t('impression.variation24h', { v: ecartApres.variationMarche }) }}</template></p>
    </section>
    <section v-if="voit.reserve && reserve.mesuree !== null"><h3>{{ t('mesures.reserve.titre') }}</h3>
      <p>{{ reserve.annoncee ? t('impression.reserveAvecAnnoncee', { h: reserve.mesuree, annoncee: reserve.annoncee, pct: reserve.pourcentage ?? '—' }) : t('impression.reserveSeule', { h: reserve.mesuree }) }}
        {{ reserve.verdict === 'ok' ? '✔' : '' }}</p>
    </section>
    <section v-if="voit.etancheite && tests[0]"><h3>{{ t('mesures.etancheite.titre') }}</h3>
      <p>{{ t('impression.etancheiteResultat', { bar: tests[0].pression_bar, resultat: t(`mesures.etancheite.${tests[0].resultat}`), date: formaterDate(tests[0].teste_le) }) }}</p>
    </section>
    <section><h3>{{ t('impression.garantieTitre') }}</h3>
      <p>{{ r.fin_garantie ? t('impression.garantieJusquAu', { date: formaterDate(String(r.fin_garantie)) }) : r.garantie_mois ? t('impression.garantieMois', { n: r.garantie_mois }) : '—' }}</p>
    </section>
    <footer>
      <p class="signature">{{ t('impression.recuEnBonEtat') }} ____________________</p>
      <p v-if="r.mentions_legales" class="mentions">{{ r.mentions_legales }}</p>
    </footer>
  </article>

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
.photos-bon { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2mm; margin-top: 2mm; }
.restitution { display: flex; flex-direction: column; gap: 5mm; width: 210mm; min-height: 297mm; margin: 0 auto; padding: 15mm; box-sizing: border-box; background: #fff; color: #000; font-size: 10pt; line-height: 1.35; }
.restitution .mesures { border-collapse: collapse; width: 100%; margin-bottom: 2mm; }
.restitution .mesures th, .restitution .mesures td { border: 0.5pt solid #999; padding: 1.5mm; text-align: center; font-variant-numeric: tabular-nums; }
.restitution footer { margin-top: auto; flex-direction: column; border-top: 1px solid #000; }
.restitution .mentions { font-size: 8pt; color: #444; }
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
