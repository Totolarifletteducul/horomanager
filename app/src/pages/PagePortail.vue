<script setup lang="ts">
// Portail client (public) : /suivi/<jeton>, ouvert par le QR code du bon de
// dépôt ou le lien des emails. Lecture seule ; jamais le nom ni le téléphone
// du client. Page non indexée par les moteurs de recherche.
import { Check, Clock, MapPin, Phone } from '@lucide/vue'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { suiviPublic } from '../api'
import { formaterDate, formaterMontant } from '../format'
import { t } from '../i18n'
import { POSITIONS } from '../mesures'

const props = defineProps<{ jeton: string }>()
type Suivi = {
  numero: string | null; marque: string | null; modele: string | null; statut: string; statut_libelle: string
  date_reception: string; date_promise: string | null; date_rendue: string | null
  historique: { statut: string; libelle: string; date: string }[]
  devis: { numero: string | null; statut: string; total_ttc_centimes: number | null; devise: string } | null
  // Mesures, étanchéité et réserve : seulement ce que l'atelier a choisi de montrer
  mesures_apres: { position: string; marche_s_j: number | null; amplitude_deg: number | null }[]
  mesures_apres_24h?: { position: string; marche_s_j: number | null; amplitude_deg: number | null }[]
  etancheite: { pression_bar: number; resultat: string } | null
  reserve?: { mesuree_h: number; annoncee_h: number | null } | null
  atelier: { nom: string; adresse: string | null; code_postal: string | null; ville: string | null; telephone: string | null; email: string | null; horaires: string | null }
}
const suivi = ref<Suivi | null>(null)
const etat = ref<'chargement' | 'ok' | 'introuvable' | 'erreur'>('chargement')

let meta: HTMLMetaElement | null = null
onMounted(async () => {
  meta = document.createElement('meta')
  meta.name = 'robots'
  meta.content = 'noindex, nofollow'
  document.head.appendChild(meta)
  try {
    const s = (await suiviPublic(props.jeton)) as Suivi | null
    suivi.value = s
    etat.value = s ? 'ok' : 'introuvable'
    if (s) document.title = `${s.marque ?? ''} ${s.modele ?? ''} — ${s.atelier.nom}`.trim()
  } catch {
    etat.value = 'erreur'
  }
})
onUnmounted(() => meta?.remove())

// Frise : étapes principales ; « devis » et « pièces » seulement si elles ont eu lieu
const ETAPES = ['recue', 'diagnostic', 'devis_envoye', 'attente_pieces', 'en_reparation', 'controle_qualite', 'prete', 'rendue']
const frise = computed(() => {
  const s = suivi.value
  if (!s) return []
  const vus = new Set(s.historique.map((h) => h.statut).concat(s.statut))
  const etapes = ETAPES.filter((e) => !['devis_envoye', 'attente_pieces'].includes(e) || vus.has(e))
  const iCourant = etapes.indexOf(s.statut)
  return etapes.map((e, i) => ({
    statut: e, libelle: t(`statuts.${e}`), date: s.historique.filter((h) => h.statut === e).at(-1)?.date ?? null,
    etat: s.statut === 'annulee' ? (vus.has(e) ? 'fait' : 'futur') : i < iCourant ? 'fait' : i === iCourant ? 'courant' : 'futur',
  }))
})
const mesure = (p: string) => suivi.value?.mesures_apres.find((m) => m.position === p) ?? null
const mesure24 = (p: string) => suivi.value?.mesures_apres_24h?.find((m) => m.position === p) ?? null
const a24h = computed(() => (suivi.value?.mesures_apres_24h?.length ?? 0) > 0)
const reserve = computed(() => suivi.value?.reserve ?? null)
const reservePct = computed(() => (reserve.value?.annoncee_h ? Math.round((Number(reserve.value.mesuree_h) / Number(reserve.value.annoncee_h)) * 100) : null))
const signe = (x: number | null | undefined) => (x === null || x === undefined ? '—' : x > 0 ? `+${x}` : String(x))
</script>

<template>
  <main class="portail">
    <p v-if="etat === 'chargement'" class="centre">{{ t('commun.chargement') }}</p>
    <section v-else-if="etat !== 'ok'" class="centre carte">
      <h1>{{ t('portail.introuvableTitre') }}</h1>
      <p>{{ etat === 'introuvable' ? t('portail.introuvable') : t('portail.erreur') }}</p>
    </section>

    <template v-else-if="suivi">
      <header>
        <p class="atelier">{{ suivi.atelier.nom }}</p>
        <h1>{{ suivi.marque }} {{ suivi.modele }}</h1>
        <p class="numero">{{ t('portail.reparation') }} {{ suivi.numero ?? '' }} · {{ t('portail.recueLe', { date: formaterDate(suivi.date_reception) }) }}</p>
      </header>

      <section class="carte statut" :class="suivi.statut">
        <p class="libelle">{{ suivi.statut_libelle }}</p>
        <p v-if="suivi.statut === 'prete'">{{ t('portail.prete') }}</p>
        <p v-else-if="suivi.date_promise && !['rendue', 'annulee'].includes(suivi.statut)">{{ t('portail.datePromise', { date: formaterDate(suivi.date_promise) }) }}</p>
        <p v-if="suivi.date_rendue">{{ t('portail.rendueLe', { date: formaterDate(suivi.date_rendue) }) }}</p>
      </section>

      <ol class="frise" :aria-label="t('portail.etapes')">
        <li v-for="e in frise" :key="e.statut" :class="e.etat">
          <span class="point"><Check v-if="e.etat === 'fait'" :size="14" aria-hidden="true" /></span>
          <span class="texte">{{ e.libelle }}<small v-if="e.date"> · {{ formaterDate(e.date) }}</small></span>
        </li>
      </ol>

      <section v-if="suivi.devis" class="carte">
        <h2>{{ t('portail.devis') }}</h2>
        <p>{{ t('documents.devis') }} {{ suivi.devis.numero }} — {{ t(`devis.statuts.${suivi.devis.statut}`) }}
          <strong v-if="suivi.devis.total_ttc_centimes !== null"> · {{ formaterMontant(suivi.devis.total_ttc_centimes, suivi.devis.devise) }}</strong></p>
        <p v-if="suivi.devis.statut === 'envoye'" class="aide">{{ t('portail.devisAccord') }}</p>
      </section>

      <section v-if="suivi.mesures_apres.length || a24h || suivi.etancheite || reserve" class="carte">
        <h2>{{ t('portail.controles') }}</h2>
        <table v-if="suivi.mesures_apres.length || a24h" class="mesures">
          <thead><tr><th></th><th v-for="p in POSITIONS" :key="p" :title="t(`mesures.positions.${p}`)">{{ p }}</th></tr></thead>
          <tbody>
            <template v-if="suivi.mesures_apres.length">
              <tr><th>{{ t('mesures.marche') }}</th><td v-for="p in POSITIONS" :key="p">{{ signe(mesure(p)?.marche_s_j) }}</td></tr>
              <tr><th>{{ t('mesures.amplitude') }}</th><td v-for="p in POSITIONS" :key="p">{{ mesure(p)?.amplitude_deg ?? '—' }}</td></tr>
            </template>
            <template v-if="a24h">
              <tr><th>{{ t('mesures.marche') }} · {{ t('mesures.heures.h24') }}</th><td v-for="p in POSITIONS" :key="p">{{ signe(mesure24(p)?.marche_s_j) }}</td></tr>
              <tr><th>{{ t('mesures.amplitude') }} · {{ t('mesures.heures.h24') }}</th><td v-for="p in POSITIONS" :key="p">{{ mesure24(p)?.amplitude_deg ?? '—' }}</td></tr>
            </template>
          </tbody>
        </table>
        <p v-if="reserve">{{ reservePct !== null ? t('portail.reserveAvecAnnoncee', { h: reserve.mesuree_h, annoncee: reserve.annoncee_h ?? '', pct: reservePct }) : t('portail.reserve', { h: reserve.mesuree_h }) }}</p>
        <p v-if="suivi.etancheite">{{ t('portail.etancheite', { bar: suivi.etancheite.pression_bar, resultat: t(`mesures.etancheite.${suivi.etancheite.resultat}`) }) }}</p>
      </section>

      <section class="carte contact">
        <h2>{{ suivi.atelier.nom }}</h2>
        <p v-if="suivi.atelier.adresse"><MapPin :size="16" aria-hidden="true" /> {{ suivi.atelier.adresse }}, {{ suivi.atelier.code_postal }} {{ suivi.atelier.ville }}</p>
        <p v-if="suivi.atelier.telephone"><Phone :size="16" aria-hidden="true" /> <a :href="`tel:${suivi.atelier.telephone}`">{{ suivi.atelier.telephone }}</a></p>
        <p v-if="suivi.atelier.horaires"><Clock :size="16" aria-hidden="true" /> {{ suivi.atelier.horaires }}</p>
        <p v-if="suivi.atelier.email"><a :href="`mailto:${suivi.atelier.email}`">{{ suivi.atelier.email }}</a></p>
      </section>
      <p class="pied">{{ t('portail.confidentialite') }}</p>
    </template>
  </main>
</template>

<style scoped>
.portail { max-width: 640px; margin: 0 auto; padding: 1.2rem 1rem 3rem; display: flex; flex-direction: column; gap: 1rem; }
.centre { text-align: center; margin-top: 3rem; }
header h1 { margin: 0.1rem 0; font-size: 1.6rem; }
.atelier { margin: 0; font-weight: 650; opacity: 0.8; }
.numero { margin: 0; opacity: 0.75; }
.carte { display: flex; flex-direction: column; gap: 0.4rem; }
.carte p, h2 { margin: 0; }
h2 { font-size: 1.05rem; }
.statut .libelle { font-size: 1.3rem; font-weight: 700; }
.statut.prete { border-color: var(--succes); }
.statut.prete .libelle { color: var(--succes); }
.frise { list-style: none; margin: 0; padding: 0 0 0 0.4rem; display: flex; flex-direction: column; }
.frise li { display: flex; gap: 0.7rem; align-items: flex-start; position: relative; padding-bottom: 0.9rem; }
.frise li:not(:last-child)::before { content: ''; position: absolute; left: 10px; top: 22px; bottom: 0; width: 2px; background: var(--bord); }
.frise li.fait:not(:last-child)::before { background: var(--succes); }
.point { flex: none; width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--bord); display: flex; align-items: center; justify-content: center; background: var(--surface); color: #fff; }
.fait .point { background: var(--succes); border-color: var(--succes); }
.courant .point { border-color: var(--accent); box-shadow: 0 0 0 4px var(--accent-doux); }
.courant .texte { font-weight: 700; }
.futur .texte { opacity: 0.55; }
.mesures { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
.mesures th, .mesures td { padding: 0.3rem; text-align: center; border-bottom: 1px solid var(--bord); font-size: 0.95rem; }
.contact p { display: flex; gap: 0.4rem; align-items: center; }
.pied { font-size: 0.8rem; opacity: 0.6; text-align: center; }
</style>
