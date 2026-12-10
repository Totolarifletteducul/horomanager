<script setup lang="ts">
// Courbe avant / après (Chart.js, double axe) : marche s/j à gauche,
// amplitude en degrés à droite, une valeur par position.
import { CategoryScale, Chart, Legend, LinearScale, LineController, LineElement, PointElement, Tooltip } from 'chart.js'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { t } from '../../i18n'
import { POSITIONS, type Grille } from '../../mesures'

Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Legend, Tooltip)

const props = defineProps<{ avant: Grille; apres: Grille }>()
const toile = ref<HTMLCanvasElement | null>(null)
let graphique: Chart | null = null

function couleur(nom: string, repli: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(nom).trim() || repli
}

function donnees() {
  const serie = (g: Grille, champ: 'marche' | 'amplitude') => POSITIONS.map((p) => g[p][champ])
  const accent = couleur('--accent', '#2f6fb0')
  const gris = couleur('--texte-doux', '#8a8f98')
  const orange = '#c77a12'
  return {
    labels: [...POSITIONS],
    datasets: [
      { label: `${t('mesures.marche')} — ${t('mesures.moments.avant')}`, data: serie(props.avant, 'marche'), yAxisID: 'y', borderColor: gris, backgroundColor: gris, borderDash: [6, 4], spanGaps: true },
      { label: `${t('mesures.marche')} — ${t('mesures.moments.apres')}`, data: serie(props.apres, 'marche'), yAxisID: 'y', borderColor: accent, backgroundColor: accent, spanGaps: true },
      { label: `${t('mesures.amplitude')} — ${t('mesures.moments.avant')}`, data: serie(props.avant, 'amplitude'), yAxisID: 'y1', borderColor: '#d9b27c', backgroundColor: '#d9b27c', borderDash: [6, 4], spanGaps: true },
      { label: `${t('mesures.amplitude')} — ${t('mesures.moments.apres')}`, data: serie(props.apres, 'amplitude'), yAxisID: 'y1', borderColor: orange, backgroundColor: orange, spanGaps: true },
    ],
  }
}

onMounted(() => {
  if (!toile.value) return
  const texte = couleur('--texte', '#222')
  const grilleC = couleur('--bord', '#ddd')
  graphique = new Chart(toile.value, {
    type: 'line',
    data: donnees(),
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { labels: { color: texte, boxWidth: 18 } } },
      scales: {
        x: { ticks: { color: texte }, grid: { color: grilleC } },
        y: { position: 'left', title: { display: true, text: 's/j', color: texte }, ticks: { color: texte }, grid: { color: grilleC } },
        y1: { position: 'right', title: { display: true, text: '°', color: texte }, ticks: { color: texte }, grid: { drawOnChartArea: false }, suggestedMin: 180, suggestedMax: 320 },
      },
    },
  })
})
watch(() => [props.avant, props.apres], () => {
  if (!graphique) return
  graphique.data = donnees()
  graphique.update()
}, { deep: true })
onBeforeUnmount(() => graphique?.destroy())
</script>

<template>
  <div class="courbe"><canvas ref="toile" role="img" :aria-label="t('mesures.courbe')"></canvas></div>
</template>

<style scoped>
.courbe { position: relative; height: 300px; }
</style>
