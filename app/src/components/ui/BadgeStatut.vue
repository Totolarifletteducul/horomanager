<script setup lang="ts">
// Pastille de couleur pour un statut de réparation (une couleur par statut).
import { computed } from 'vue'
import { COULEURS_STATUT, estStatut, libelleStatut } from '../../statuts'
import { theme } from '../../composables/theme'

const props = defineProps<{ statut: string }>()
const style = computed(() => {
  if (!estStatut(props.statut)) return {}
  const c = COULEURS_STATUT[props.statut]
  return theme.value === 'sombre'
    ? { background: c.fondSombre, color: c.texteSombre }
    : { background: c.fond, color: c.texte }
})
</script>

<template>
  <span class="badge" :style="style">{{ libelleStatut(statut) }}</span>
</template>

<style scoped>
.badge {
  display: inline-block; padding: 0.15rem 0.7rem; border-radius: 999px;
  font-size: 0.95rem; font-weight: 600; white-space: nowrap;
  background: var(--surface-2); color: var(--texte);
}
</style>
