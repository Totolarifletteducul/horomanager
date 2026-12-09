<script setup lang="ts">
import { AlarmClock, Hourglass, MailQuestion, PackageCheck } from '@lucide/vue'
import { t } from '../../i18n'
import type { Alerte } from '../../reparations'

defineProps<{ alertes: Alerte[] }>()
const icones = { en_retard: AlarmClock, bloquee: Hourglass, devis_sans_reponse: MailQuestion, non_retiree: PackageCheck }
</script>

<template>
  <span v-for="a in alertes" :key="a" class="alerte" :class="a" :title="t(`alertes.${a}`)">
    <component :is="icones[a]" :size="16" aria-hidden="true" />{{ t(`alertes.${a}`) }}
  </span>
</template>

<style scoped>
.alerte {
  display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.05rem 0.5rem; margin-right: 0.3rem;
  border-radius: 999px; font-size: 0.85rem; font-weight: 600; border: 1px solid currentColor; white-space: nowrap;
}
.en_retard, .bloquee { color: var(--danger); }
.devis_sans_reponse, .non_retiree { color: var(--alerte); }
</style>
