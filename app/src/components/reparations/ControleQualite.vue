<script setup lang="ts">
// Contrôle qualité : chaque point est « OK » ou « Non applicable » (ex. pas de
// test d'étanchéité sur une montre vintage), avec une raison facultative.
// Contrôle complet = aucun point laissé « à faire ».
import { computed, reactive, ref, watch } from 'vue'
import { t } from '../../i18n'
import { etatPoint, POINTS_CONTROLE, type EtatPoint, type PointControle } from '../../reparations'

const props = defineProps<{ actuel?: string | null }>()
const points = reactive<Record<PointControle, EtatPoint>>(Object.fromEntries(POINTS_CONTROLE.map((p) => [p, false])) as Record<PointControle, EtatPoint>)
const raisons = reactive<Partial<Record<PointControle, string>>>({})
const note = ref('')

watch(() => props.actuel, (json) => {
  try {
    const c = json ? JSON.parse(json) : {}
    for (const p of POINTS_CONTROLE) {
      const e = etatPoint(c, p)
      points[p] = e === 'ok' ? true : e === 'na' ? 'na' : false
      raisons[p] = c.raisons?.[p] ?? ''
    }
    note.value = c.note ?? ''
  } catch { /* contrôle illisible : on repart de zéro */ }
}, { immediate: true })

function choisir(p: PointControle, valeur: EtatPoint) {
  points[p] = points[p] === valeur ? false : valeur   // second clic : on décoche
}

const complet = computed(() => POINTS_CONTROLE.every((p) => points[p] !== false))
defineExpose({ points, raisons, note, complet })
</script>

<template>
  <fieldset class="controle">
    <legend>{{ t('controle.titre') }}</legend>
    <div v-for="p in POINTS_CONTROLE" :key="p" class="point">
      <div class="libelle"><strong>{{ t(`controle.${p}`) }}</strong> <small>{{ t(`controle.${p}_aide`) }}</small></div>
      <div class="choix" role="group" :aria-label="t(`controle.${p}`)">
        <button type="button" :class="{ actif: points[p] === true }" :aria-pressed="points[p] === true" @click="choisir(p, true)">✔ {{ t('controle.ok') }}</button>
        <button type="button" :class="{ actif: points[p] === 'na', na: true }" :aria-pressed="points[p] === 'na'" @click="choisir(p, 'na')">{{ t('controle.na') }}</button>
      </div>
      <input v-if="points[p] === 'na'" v-model="raisons[p]" class="raison" :placeholder="t('controle.raisonAide')" :aria-label="t('controle.raison')" />
    </div>
    <label class="note">{{ t('controle.note') }}<input v-model="note" /></label>
    <p :class="complet ? 'ok' : 'aide'">{{ complet ? t('controle.complet') : t('controle.incomplet') }}</p>
  </fieldset>
</template>

<style scoped>
.controle { border: 1px solid var(--bord); border-radius: var(--rayon); padding: 0.75rem 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
legend { font-weight: 650; padding: 0 0.3rem; }
.point { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.8rem; }
.libelle { flex: 1 1 14rem; }
.libelle small { opacity: 0.75; }
.choix { display: flex; gap: 0.4rem; }
.choix button { min-height: var(--tactile); min-width: 5.5rem; padding: 0 0.7rem; border: 2px solid var(--bord); border-radius: var(--rayon); background: var(--surface); color: var(--texte); cursor: pointer; font: inherit; }
.choix button.actif { border-color: var(--succes); color: var(--succes); font-weight: 650; }
.choix button.na.actif { border-color: var(--accent); color: var(--accent); }
.raison { flex-basis: 100%; min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font: inherit; }
.note { display: flex; flex-direction: column; gap: 0.3rem; margin-top: 0.4rem; }
.note input { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); }
.ok { color: var(--succes); font-weight: 600; margin: 0.3rem 0 0; }
.aide { margin: 0.3rem 0 0; }
</style>
