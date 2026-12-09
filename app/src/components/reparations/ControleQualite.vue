<script setup lang="ts">
// Liste à cocher du contrôle qualité. Tous les points cochés = contrôle valide.
import { computed, reactive, ref, watch } from 'vue'
import { t } from '../../i18n'
import { POINTS_CONTROLE, type PointControle } from '../../reparations'

const props = defineProps<{ actuel?: string | null }>()
const points = reactive<Record<PointControle, boolean>>(Object.fromEntries(POINTS_CONTROLE.map((p) => [p, false])) as Record<PointControle, boolean>)
const note = ref('')

watch(() => props.actuel, (json) => {
  try {
    const c = json ? JSON.parse(json) : {}
    for (const p of POINTS_CONTROLE) points[p] = c[p] === true
    note.value = c.note ?? ''
  } catch { /* contrôle illisible : on repart de zéro */ }
}, { immediate: true })

const complet = computed(() => POINTS_CONTROLE.every((p) => points[p]))
defineExpose({ points, note, complet })
</script>

<template>
  <fieldset class="controle">
    <legend>{{ t('controle.titre') }}</legend>
    <label v-for="p in POINTS_CONTROLE" :key="p" class="case">
      <input v-model="points[p]" type="checkbox" />
      <span><strong>{{ t(`controle.${p}`) }}</strong> — {{ t(`controle.${p}_aide`) }}</span>
    </label>
    <label class="note">{{ t('controle.note') }}<input v-model="note" /></label>
    <p :class="complet ? 'ok' : 'aide'">{{ complet ? t('controle.complet') : t('controle.incomplet') }}</p>
  </fieldset>
</template>

<style scoped>
.controle { border: 1px solid var(--bord); border-radius: var(--rayon); padding: 0.75rem 1rem; display: flex; flex-direction: column; gap: 0.35rem; }
legend { font-weight: 650; padding: 0 0.3rem; }
.case { display: flex; align-items: center; gap: 0.7rem; min-height: var(--tactile); }
.case input { width: 24px; height: 24px; flex: none; }
.note { display: flex; flex-direction: column; gap: 0.3rem; margin-top: 0.4rem; }
.note input { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); }
.ok { color: var(--succes); font-weight: 600; margin: 0.3rem 0 0; }
.aide { margin: 0.3rem 0 0; }
</style>
