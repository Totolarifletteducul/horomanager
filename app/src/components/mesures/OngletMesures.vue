<script setup lang="ts">
// Onglet « Mesures » : profil de tolérances, grilles avant / après à 0 h et
// 24 h, écart 0 h → 24 h, courbe, import CSV d'un chronocomparateur, réserve
// de marche, tests d'étanchéité, et ce que le client voit (choix de l'atelier).
import { useQuery } from '@powersync/vue'
import { Trash2, Upload } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { ajouterTestEtancheite, choisirInfoClient, choisirProfil, enregistrerReserve, enregistrerReserveAnnoncee, importerMesures, supprimerTestEtancheite } from '../../actionsMesures'
import { notifier } from '../../composables/notifications'
import { formaterDate } from '../../format'
import { t } from '../../i18n'
import {
  construireGrille, ecart24h, HEURES, importerCsv, INFOS_CLIENT, lireHeures, profilsAtelier, toleranceHeure, verdictReserve,
  type Grille, type Heure, type InfoClient, type Moment,
} from '../../mesures'
import { role } from '../../session'
import Bouton from '../ui/Bouton.vue'
import CourbeMesures from './CourbeMesures.vue'
import GrilleMesures from './GrilleMesures.vue'

const props = defineProps<{ reparationId: string; profil: string | null; terminee: boolean }>()
const params = computed(() => [props.reparationId])
const lectureSeule = computed(() => role.value === 'comptoir' || props.terminee)
const MOMENTS: Moment[] = ['avant', 'apres']

type LigneMesure = { moment: string; heure: number | null; position: string; marche_s_j: number | null; amplitude_deg: number | null; defaut_repere_ms: number | null; mesure_le: string }
const { data: lignes } = useQuery<LigneMesure>(
  'SELECT moment, heure, position, marche_s_j, amplitude_deg, defaut_repere_ms, mesure_le FROM mesures_reglage WHERE reparation_id = ?', params)
// heure vide (lignes d'avant l'étape E1) = 0 h
const grilles = computed(() => {
  const g = {} as Record<string, Grille>
  for (const m of MOMENTS) for (const h of HEURES) {
    g[`${m}-${h}`] = construireGrille(lignes.value.filter((l) => l.moment === m && (l.heure ?? 0) === h))
  }
  return g
})
const grille = (m: Moment, h: Heure) => grilles.value[`${m}-${h}`]

const { data: reglages } = useQuery<{ profils_tolerance: string | null }>('SELECT profils_tolerance FROM ateliers LIMIT 1')
const profils = computed(() => profilsAtelier(reglages.value[0]?.profils_tolerance))
const nomProfil = computed(() => (props.profil && profils.value[props.profil] ? props.profil : 'standard'))
const tolerance = computed(() => profils.value[nomProfil.value])
const libelleProfil = (nom: string) => { const k = `mesures.profils.${nom}`; const l = t(k); return l === k ? nom : l }
const ecart = (m: Moment) => ecart24h(grille(m, 0), grille(m, 24), tolerance.value)

// Courbe : avant / après, à l'heure choisie
const heureCourbe = ref<Heure>(0)

// Import CSV
const momentImport = ref<Moment>('avant')
const heureImport = ref<Heure>(0)
const fichier = ref<HTMLInputElement | null>(null)
async function importer(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (!f) return
  const r = importerCsv(await f.text())
  if (fichier.value) fichier.value.value = ''
  if (r.erreur) return notifier('erreur', t(`mesures.import.${r.erreur}`))
  if (!r.mesures.length) return notifier('erreur', t('mesures.import.aucune'))
  await importerMesures(props.reparationId, momentImport.value, r.mesures, f.name, heureImport.value)
  notifier('succes', t('mesures.import.ok', { n: r.mesures.length, moment: `${t(`mesures.moments.${momentImport.value}`)} — ${heureImport.value} h` }))
}

// Réparation : réserve de marche, montre, informations montrées au client
type Fiche = {
  montre_id: string; reserve_avant_h: number | null; reserve_apres_h: number | null; reserve_marche_h: number | null
  client_voit_mesures: number | null; client_voit_etancheite: number | null; client_voit_reserve: number | null
}
const { data: fiches } = useQuery<Fiche>(
  `SELECT r.montre_id, r.reserve_avant_h, r.reserve_apres_h, m.reserve_marche_h,
          r.client_voit_mesures, r.client_voit_etancheite, r.client_voit_reserve
     FROM reparations r LEFT JOIN montres m ON m.id = r.montre_id WHERE r.id = ?`, params)
const fiche = computed(() => fiches.value[0] ?? null)

const reserve = ref({ annoncee: '', avant: '', apres: '' })
const enSaisie = ref<string | null>(null)
const texteHeures = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v))
watch(fiche, (f) => {
  if (!f) return
  if (enSaisie.value !== 'annoncee') reserve.value.annoncee = texteHeures(f.reserve_marche_h)
  if (enSaisie.value !== 'avant') reserve.value.avant = texteHeures(f.reserve_avant_h)
  if (enSaisie.value !== 'apres') reserve.value.apres = texteHeures(f.reserve_apres_h)
}, { immediate: true })
async function validerReserve(champ: 'annoncee' | 'avant' | 'apres') {
  enSaisie.value = null
  const f = fiche.value
  if (!f) return
  const v = lireHeures(reserve.value[champ])
  if (Number.isNaN(v) || (champ === 'annoncee' && v === 0)) {
    notifier('erreur', t('mesures.reserve.invalide'))
    reserve.value[champ] = texteHeures(champ === 'annoncee' ? f.reserve_marche_h : champ === 'avant' ? f.reserve_avant_h : f.reserve_apres_h)
    return
  }
  if (champ === 'annoncee') {
    if (v !== f.reserve_marche_h) await enregistrerReserveAnnoncee(f.montre_id, v)
  } else if (v !== (champ === 'avant' ? f.reserve_avant_h : f.reserve_apres_h)) {
    await enregistrerReserve(props.reparationId, champ, v)
  }
}
const verdictR = (m: Moment) => verdictReserve(m === 'avant' ? fiche.value?.reserve_avant_h : fiche.value?.reserve_apres_h,
  fiche.value?.reserve_marche_h, tolerance.value.reserve_min_pct)

// Informations montrées au client : décision de l'atelier, réparation par réparation
const peutChoisirInfos = computed(() => role.value !== 'comptoir')
const infoVisible = (i: InfoClient) => !!fiche.value?.[`client_voit_${i}`]
async function basculerInfo(i: InfoClient, e: Event) {
  await choisirInfoClient(props.reparationId, i, (e.target as HTMLInputElement).checked)
}

// Étanchéité
const { data: tests } = useQuery<{ id: string; pression_bar: number; resultat: string; methode: string | null; note: string | null; teste_le: string }>(
  'SELECT id, pression_bar, resultat, methode, note, teste_le FROM tests_etancheite WHERE reparation_id = ? ORDER BY teste_le DESC', params)
const te = ref({ pression: '', resultat: 'ok' as 'ok' | 'echec', methode: '', note: '' })
async function ajouterTest() {
  const p = Number(te.value.pression.replace(',', '.'))
  if (!(p > 0 && p < 1000)) return notifier('erreur', t('mesures.etancheite.pressionInvalide'))
  await ajouterTestEtancheite(props.reparationId, { ...te.value, pression: Math.round(p * 10) / 10 })
  te.value = { pression: '', resultat: 'ok', methode: te.value.methode, note: '' }
  notifier('succes', t('mesures.etancheite.ajoute'))
}
const signe = (x: number | null) => (x === null ? '—' : x > 0 ? `+${x}` : String(x))
</script>

<template>
  <div class="mesures">
    <fieldset class="infos-client" :disabled="!peutChoisirInfos">
      <legend>{{ t('mesures.infosClient.titre') }}</legend>
      <label v-for="i in INFOS_CLIENT" :key="i" class="case">
        <input type="checkbox" :checked="infoVisible(i)" @change="basculerInfo(i, $event)" />{{ t(`mesures.infosClient.${i}`) }}
      </label>
      <small class="aide">{{ t('mesures.infosClient.aide') }}</small>
    </fieldset>

    <div class="barre">
      <label class="champ en-ligne">{{ t('mesures.profil') }}
        <select :value="nomProfil" :disabled="lectureSeule" @change="choisirProfil(reparationId, ($event.target as HTMLSelectElement).value)">
          <option v-for="(_, nom) in profils" :key="nom" :value="nom">{{ libelleProfil(String(nom)) }}</option>
        </select>
      </label>
      <small class="aide">{{ t('mesures.toleranceResume', { min: tolerance.moyenne_min, max: tolerance.moyenne_max, ecart: tolerance.ecart_max, ampl: tolerance.amplitude_min_pendu }) }}</small>
      <div v-if="!lectureSeule" class="import">
        <select v-model="momentImport" :aria-label="t('mesures.import.moment')"><option value="avant">{{ t('mesures.moments.avant') }}</option><option value="apres">{{ t('mesures.moments.apres') }}</option></select>
        <select v-model.number="heureImport" :aria-label="t('mesures.heure')"><option v-for="h in HEURES" :key="h" :value="h">{{ t(`mesures.heures.h${h}`) }}</option></select>
        <input ref="fichier" type="file" accept=".csv,.txt,text/csv" class="cache" @change="importer" />
        <Bouton variante="secondaire" @click="fichier?.click()"><Upload :size="16" aria-hidden="true" />{{ t('mesures.import.bouton') }}</Bouton>
      </div>
    </div>

    <section v-for="m in MOMENTS" :key="m" class="moment">
      <h3>{{ t(`mesures.moments.${m}`) }}</h3>
      <div class="grilles">
        <div v-for="h in HEURES" :key="h">
          <h4>{{ t(`mesures.heures.h${h}`) }}</h4>
          <GrilleMesures :reparation-id="reparationId" :moment="m" :heure="h" :grille="grille(m, h)" :tolerance="toleranceHeure(tolerance, h)" :lecture-seule="lectureSeule" />
        </div>
      </div>
      <p v-if="ecart(m).variationMarche !== null || ecart(m).baisseAmplitudePendu !== null" class="ecart24">
        {{ t('mesures.ecart24.titre') }} :
        <span :class="ecart(m).verdict ? `v-${ecart(m).verdict}` : ''">{{ t('mesures.ecart24.marche', { v: ecart(m).variationMarche ?? '—', max: tolerance.variation_24h_max }) }}</span>
        · {{ t('mesures.ecart24.amplitude', { plat: signe(ecart(m).baisseAmplitudePlat), pendu: signe(ecart(m).baisseAmplitudePendu) }) }}
      </p>
    </section>

    <section>
      <div class="titre-courbe">
        <h3>{{ t('mesures.courbe') }}</h3>
        <select v-model.number="heureCourbe" :aria-label="t('mesures.heure')"><option v-for="h in HEURES" :key="h" :value="h">{{ t(`mesures.heures.h${h}`) }}</option></select>
      </div>
      <CourbeMesures :avant="grille('avant', heureCourbe)" :apres="grille('apres', heureCourbe)" />
    </section>

    <section class="reserve">
      <h3>{{ t('mesures.reserve.titre') }}</h3>
      <div class="ligne">
        <label class="champ">{{ t('mesures.reserve.annoncee') }}
          <input v-model="reserve.annoncee" inputmode="decimal" :readonly="lectureSeule" class="court" @focus="enSaisie = 'annoncee'" @change="validerReserve('annoncee')" @blur="enSaisie = null" />
        </label>
        <label v-for="m in MOMENTS" :key="m" class="champ">{{ t(`mesures.reserve.${m}`) }}
          <input v-model="reserve[m]" inputmode="decimal" :readonly="lectureSeule" class="court"
            :class="verdictR(m).verdict ? `v-${verdictR(m).verdict}` : ''" @focus="enSaisie = m" @change="validerReserve(m)" @blur="enSaisie = null" />
          <small v-if="verdictR(m).pourcentage !== null" :class="`v-${verdictR(m).verdict}`">{{ t('mesures.reserve.pourcentage', { p: verdictR(m).pourcentage ?? '', min: tolerance.reserve_min_pct }) }}</small>
        </label>
      </div>
      <small class="aide">{{ t('mesures.reserve.aide') }}</small>
    </section>

    <section class="etancheite">
      <h3>{{ t('mesures.etancheite.titre') }}</h3>
      <ul v-if="tests.length">
        <li v-for="x in tests" :key="x.id">
          {{ formaterDate(x.teste_le) }} · {{ x.pression_bar }} bar ·
          <strong :class="x.resultat === 'ok' ? 'v-ok' : 'v-hors'">{{ t(`mesures.etancheite.${x.resultat}`) }}</strong>
          <template v-if="x.methode"> · {{ x.methode }}</template><template v-if="x.note"> · {{ x.note }}</template>
          <button v-if="!lectureSeule" type="button" class="suppr" :aria-label="t('facturation.retirer')" @click="supprimerTestEtancheite(x.id)"><Trash2 :size="16" /></button>
        </li>
      </ul>
      <p v-else class="aide">{{ t('mesures.etancheite.aucun') }}</p>
      <form v-if="!lectureSeule" class="ajout" @submit.prevent="ajouterTest">
        <input v-model="te.pression" inputmode="decimal" :placeholder="t('mesures.etancheite.pression')" class="court" />
        <select v-model="te.resultat"><option value="ok">{{ t('mesures.etancheite.ok') }}</option><option value="echec">{{ t('mesures.etancheite.echec') }}</option></select>
        <input v-model="te.methode" :placeholder="t('mesures.etancheite.methode')" />
        <input v-model="te.note" :placeholder="t('mesures.etancheite.note')" />
        <Bouton type="submit" variante="secondaire">{{ t('mesures.etancheite.ajouter') }}</Bouton>
      </form>
    </section>
  </div>
</template>

<style scoped>
.mesures { display: flex; flex-direction: column; gap: 1.2rem; }
.barre { display: flex; flex-wrap: wrap; gap: 0.8rem; align-items: center; }
.import { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-left: auto; }
.cache { display: none; }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
.champ.en-ligne { flex-direction: row; gap: 0.5rem; align-items: center; }
select, input { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font: inherit; font-weight: 400; }
.moment { display: flex; flex-direction: column; gap: 0.4rem; }
.grilles { display: grid; grid-template-columns: repeat(auto-fit, minmax(330px, 1fr)); gap: 1.5rem; }
h3 { margin: 0 0 0.4rem; }
h4 { margin: 0 0 0.3rem; font-size: 0.95rem; opacity: 0.85; }
.ecart24 { margin: 0; }
.titre-courbe { display: flex; gap: 0.8rem; align-items: center; }
.reserve .ligne { display: flex; flex-wrap: wrap; gap: 1rem; }
.infos-client { border: 1px solid var(--bord); border-radius: var(--rayon); padding: 0.6rem 1rem; display: flex; flex-wrap: wrap; gap: 0.4rem 1.2rem; align-items: center; }
.infos-client legend { font-weight: 650; padding: 0 0.3rem; }
.infos-client .aide { flex-basis: 100%; }
.case { display: flex; gap: 0.5rem; align-items: center; min-height: var(--tactile); }
.case input { width: 22px; height: 22px; min-height: 0; }
.etancheite ul { margin: 0 0 0.6rem; padding-left: 1.2rem; }
.ajout { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.court { width: 8rem; }
.v-ok { color: var(--succes); }
input.v-ok { border-color: var(--succes); }
.v-hors { color: var(--erreur, #c0392b); }
input.v-hors { border-color: var(--erreur, #c0392b); }
.suppr { border: 0; background: none; color: var(--texte); cursor: pointer; min-width: 32px; min-height: 32px; vertical-align: middle; }
</style>
