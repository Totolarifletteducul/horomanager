<script setup lang="ts">
// Temps passé : chronomètre (démarrer / arrêter) + ajout manuel.
// Compare le temps réel au temps vendu (prestation choisie à la réception).
import { useQuery } from '@powersync/vue'
import { Play, Plus, Square } from '@lucide/vue'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ajouterTempsManuel, arreterChrono, demarrerChrono } from '../../actionsReparation'
import { formaterDate } from '../../format'
import { t } from '../../i18n'
import { formaterDuree, minutesEntre } from '../../reparations'
import { session } from '../../session'
import Bouton from '../ui/Bouton.vue'

const props = defineProps<{ reparationId: string; tempsVenduMinutes?: number | null }>()
const params = computed(() => [props.reparationId])

const { data: temps } = useQuery<{ id: string; debut: string | null; fin: string | null; minutes: number | null; note: string | null; membre_id: string | null; qui: string | null }>(
  `SELECT t.id, t.debut, t.fin, t.minutes, t.note, t.membre_id, m.nom_affiche AS qui
     FROM temps_passes t LEFT JOIN membres m ON m.id = t.membre_id
    WHERE t.reparation_id = ? ORDER BY COALESCE(t.debut, t.created_at) DESC`, params)

const maintenant = ref(Date.now())
let minuterie: ReturnType<typeof setInterval> | undefined
onMounted(() => { minuterie = setInterval(() => (maintenant.value = Date.now()), 1000) })
onUnmounted(() => clearInterval(minuterie))

const monChrono = computed(() =>
  temps.value.find((x) => x.debut && !x.fin && x.membre_id === session.value?.utilisateur.membre_id) ?? null,
)
const ecoule = computed(() => {
  if (!monChrono.value?.debut) return ''
  const s = Math.max(0, Math.floor((maintenant.value - new Date(monChrono.value.debut).getTime()) / 1000))
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
})
const total = computed(() =>
  temps.value.reduce((somme, x) => somme + (x.minutes ?? (x.debut && !x.fin ? minutesEntre(x.debut, new Date(maintenant.value)) : 0)), 0),
)

const manuel = ref('')
const note = ref('')
async function ajouter() {
  const minutes = Number(manuel.value)
  if (!Number.isFinite(minutes) || minutes <= 0) return
  await ajouterTempsManuel(props.reparationId, Math.round(minutes), note.value)
  manuel.value = ''
  note.value = ''
}
</script>

<template>
  <div class="chrono">
    <div class="haut">
      <div v-if="monChrono" class="ecoule">{{ ecoule }}</div>
      <Bouton v-if="!monChrono" @click="demarrerChrono(reparationId)"><Play :size="20" aria-hidden="true" />{{ t('temps.demarrer') }}</Bouton>
      <Bouton v-else variante="danger" @click="arreterChrono(monChrono.id, monChrono.debut!)"><Square :size="20" aria-hidden="true" />{{ t('temps.arreter') }}</Bouton>
      <div class="totaux">
        <span>{{ t('temps.total') }} : <strong>{{ formaterDuree(total) }}</strong></span>
        <span v-if="tempsVenduMinutes">{{ t('temps.vendu') }} : <strong>{{ formaterDuree(tempsVenduMinutes) }}</strong>
          <em :class="total > tempsVenduMinutes ? 'depasse' : 'ok'">({{ total > tempsVenduMinutes ? '+' : '−' }}{{ formaterDuree(Math.abs(total - tempsVenduMinutes)) }})</em>
        </span>
      </div>
    </div>
    <form class="manuel" @submit.prevent="ajouter">
      <input v-model="manuel" inputmode="numeric" :placeholder="t('temps.minutes')" :aria-label="t('temps.minutes')" />
      <input v-model="note" :placeholder="t('temps.note')" :aria-label="t('temps.note')" class="large" />
      <Bouton type="submit" variante="secondaire"><Plus :size="18" aria-hidden="true" />{{ t('temps.ajouter') }}</Bouton>
    </form>
    <table v-if="temps.length">
      <tr v-for="x in temps" :key="x.id">
        <td>{{ x.debut ? formaterDate(x.debut) + ' ' + new Date(x.debut).toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' }) : '—' }}</td>
        <td>{{ x.qui }}</td>
        <td>{{ x.fin || !x.debut ? formaterDuree(x.minutes ?? 0) : t('temps.enCours') }}</td>
        <td class="doux">{{ x.note }}</td>
      </tr>
    </table>
  </div>
</template>

<style scoped>
.chrono { display: flex; flex-direction: column; gap: 1rem; }
.haut { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
.ecoule { font-size: 2rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.totaux { display: flex; flex-direction: column; margin-left: auto; text-align: right; }
.depasse { color: var(--danger); font-style: normal; }
.ok { color: var(--succes); font-style: normal; }
.manuel { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.manuel input { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); width: 8rem; }
.manuel .large { flex: 1; min-width: 10rem; }
table { width: 100%; border-collapse: collapse; }
td { padding: 0.5rem; border-bottom: 1px solid var(--bord); }
.doux { color: var(--texte-doux); }
</style>
