<script setup lang="ts">
// Onglet « Mesures » : profil de tolérances, grilles avant / après, courbe,
// import CSV d'un chronocomparateur, tests d'étanchéité.
import { useQuery } from '@powersync/vue'
import { Trash2, Upload } from '@lucide/vue'
import { computed, ref } from 'vue'
import { ajouterTestEtancheite, choisirProfil, importerMesures, supprimerTestEtancheite } from '../../actionsMesures'
import { notifier } from '../../composables/notifications'
import { formaterDate } from '../../format'
import { t } from '../../i18n'
import { construireGrille, importerCsv, profilsAtelier, type Moment } from '../../mesures'
import { role } from '../../session'
import Bouton from '../ui/Bouton.vue'
import CourbeMesures from './CourbeMesures.vue'
import GrilleMesures from './GrilleMesures.vue'

const props = defineProps<{ reparationId: string; profil: string | null; terminee: boolean }>()
const params = computed(() => [props.reparationId])
const lectureSeule = computed(() => role.value === 'comptoir' || props.terminee)

type LigneMesure = { moment: string; position: string; marche_s_j: number | null; amplitude_deg: number | null; defaut_repere_ms: number | null; mesure_le: string }
const { data: lignes } = useQuery<LigneMesure>(
  'SELECT moment, position, marche_s_j, amplitude_deg, defaut_repere_ms, mesure_le FROM mesures_reglage WHERE reparation_id = ?', params)
const avant = computed(() => construireGrille(lignes.value.filter((l) => l.moment === 'avant')))
const apres = computed(() => construireGrille(lignes.value.filter((l) => l.moment === 'apres')))

const { data: reglages } = useQuery<{ profils_tolerance: string | null }>('SELECT profils_tolerance FROM ateliers LIMIT 1')
const profils = computed(() => profilsAtelier(reglages.value[0]?.profils_tolerance))
const nomProfil = computed(() => (props.profil && profils.value[props.profil] ? props.profil : 'standard'))
const tolerance = computed(() => profils.value[nomProfil.value])
const libelleProfil = (nom: string) => { const k = `mesures.profils.${nom}`; const l = t(k); return l === k ? nom : l }

// Import CSV
const momentImport = ref<Moment>('avant')
const fichier = ref<HTMLInputElement | null>(null)
async function importer(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (!f) return
  const r = importerCsv(await f.text())
  if (fichier.value) fichier.value.value = ''
  if (r.erreur) return notifier('erreur', t(`mesures.import.${r.erreur}`))
  if (!r.mesures.length) return notifier('erreur', t('mesures.import.aucune'))
  await importerMesures(props.reparationId, momentImport.value, r.mesures, f.name)
  notifier('succes', t('mesures.import.ok', { n: r.mesures.length, moment: t(`mesures.moments.${momentImport.value}`) }))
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
</script>

<template>
  <div class="mesures">
    <div class="barre">
      <label class="champ en-ligne">{{ t('mesures.profil') }}
        <select :value="nomProfil" :disabled="lectureSeule" @change="choisirProfil(reparationId, ($event.target as HTMLSelectElement).value)">
          <option v-for="(_, nom) in profils" :key="nom" :value="nom">{{ libelleProfil(String(nom)) }}</option>
        </select>
      </label>
      <small class="aide">{{ t('mesures.toleranceResume', { min: tolerance.moyenne_min, max: tolerance.moyenne_max, ecart: tolerance.ecart_max, ampl: tolerance.amplitude_min_pendu }) }}</small>
      <div v-if="!lectureSeule" class="import">
        <select v-model="momentImport" :aria-label="t('mesures.import.moment')"><option value="avant">{{ t('mesures.moments.avant') }}</option><option value="apres">{{ t('mesures.moments.apres') }}</option></select>
        <input ref="fichier" type="file" accept=".csv,.txt,text/csv" class="cache" @change="importer" />
        <Bouton variante="secondaire" @click="fichier?.click()"><Upload :size="16" aria-hidden="true" />{{ t('mesures.import.bouton') }}</Bouton>
      </div>
    </div>

    <div class="grilles">
      <section><h3>{{ t('mesures.moments.avant') }}</h3><GrilleMesures :reparation-id="reparationId" moment="avant" :grille="avant" :tolerance="tolerance" :lecture-seule="lectureSeule" /></section>
      <section><h3>{{ t('mesures.moments.apres') }}</h3><GrilleMesures :reparation-id="reparationId" moment="apres" :grille="apres" :tolerance="tolerance" :lecture-seule="lectureSeule" /></section>
    </div>

    <CourbeMesures :avant="avant" :apres="apres" />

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
.import { display: flex; gap: 0.5rem; margin-left: auto; }
.cache { display: none; }
.champ.en-ligne { display: flex; gap: 0.5rem; align-items: center; font-weight: 550; }
select, input { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font: inherit; }
.grilles { display: grid; grid-template-columns: repeat(auto-fit, minmax(330px, 1fr)); gap: 1.5rem; }
h3 { margin: 0 0 0.4rem; }
.etancheite ul { margin: 0 0 0.6rem; padding-left: 1.2rem; }
.ajout { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.court { width: 8rem; }
.v-ok { color: var(--succes); }
.v-hors { color: var(--erreur, #c0392b); }
.suppr { border: 0; background: none; color: var(--texte); cursor: pointer; min-width: 32px; min-height: 32px; vertical-align: middle; }
</style>
