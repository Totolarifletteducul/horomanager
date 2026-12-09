<script setup lang="ts">
// Indicateur de la barre du haut : en ligne / hors-ligne / n modifications en attente.
import { useStatus } from '@powersync/vue'
import { CloudOff, Cloud, RefreshCw } from '@lucide/vue'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { t } from '../../i18n'
import { enAttente, horsLigneSimule } from '../../session'

const statut = useStatus()
const reseau = ref(navigator.onLine)
const surReseau = () => (reseau.value = navigator.onLine)
onMounted(() => {
  window.addEventListener('online', surReseau)
  window.addEventListener('offline', surReseau)
})
onUnmounted(() => {
  window.removeEventListener('online', surReseau)
  window.removeEventListener('offline', surReseau)
})

const etat = computed(() => {
  if (horsLigneSimule.value) return { classe: 'hors', texte: t('synchro.horsLigneSimule'), icone: CloudOff }
  if (!reseau.value) return { classe: 'hors', texte: t('synchro.horsLigne'), icone: CloudOff }
  if (statut.value.connected) return { classe: 'ok', texte: t('synchro.enLigne'), icone: Cloud }
  if (statut.value.connecting) return { classe: 'attente', texte: t('synchro.connexion'), icone: RefreshCw }
  return { classe: 'hors', texte: t('synchro.serveurInjoignable'), icone: CloudOff }
})

const infobulle = computed(() =>
  t('synchro.derniereSynchro', {
    heure: statut.value.lastSyncedAt ? statut.value.lastSyncedAt.toLocaleTimeString('fr-CH') : t('synchro.jamais'),
  }),
)
</script>

<template>
  <div class="indicateur" :class="etat.classe" :title="infobulle" role="status">
    <component :is="etat.icone" :size="20" aria-hidden="true" />
    <span class="texte">{{ etat.texte }}</span>
    <span class="attente" :class="{ zero: enAttente === 0 }">
      {{ enAttente > 0 ? t('synchro.enAttente', { n: enAttente }) : t('synchro.aJour') }}
    </span>
  </div>
</template>

<style scoped>
.indicateur {
  display: inline-flex; align-items: center; gap: 0.5rem; min-height: var(--tactile);
  padding: 0.35rem 0.8rem; border-radius: 999px; border: 2px solid var(--bord); background: var(--surface);
  white-space: nowrap;
}
.ok { border-color: var(--succes); color: var(--succes); }
.attente { color: var(--alerte); }
.indicateur.attente { border-color: var(--alerte); }
.hors { border-color: var(--danger); color: var(--danger); }
.texte { font-weight: 600; }
span.attente { color: var(--alerte); font-weight: 600; }
span.attente.zero { color: var(--texte-doux); font-weight: 400; }
@media (max-width: 700px) { .texte { display: none; } }
</style>
