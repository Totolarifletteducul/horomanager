<script setup lang="ts">
// Fenêtre par-dessus la page. Se ferme avec Échap, la croix ou un clic à côté.
import { X } from '@lucide/vue'
import { nextTick, ref, useId, watch } from 'vue'
import { t } from '../../i18n'

const ouverte = defineModel<boolean>('ouverte', { default: false })
defineProps<{ titre: string; large?: boolean }>()
const id = useId()
const boite = ref<HTMLElement | null>(null)

watch(ouverte, async (v) => {
  if (v) {
    await nextTick()
    boite.value?.querySelector<HTMLElement>('input, button, select, textarea')?.focus()
  }
})
</script>

<template>
  <Teleport to="body">
    <div v-if="ouverte" class="fond" @mousedown.self="ouverte = false" @keydown.esc="ouverte = false">
      <div ref="boite" class="boite" :class="{ large }" role="dialog" aria-modal="true" :aria-labelledby="id">
        <header>
          <h2 :id="id">{{ titre }}</h2>
          <button class="fermer" :aria-label="t('commun.fermer')" @click="ouverte = false"><X :size="22" /></button>
        </header>
        <slot />
        <footer v-if="$slots.pied"><slot name="pied" /></footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.fond {
  position: fixed; inset: 0; z-index: 50; background: rgba(0, 0, 0, 0.45);
  display: flex; align-items: flex-start; justify-content: center; padding: 8vh 1rem 1rem;
}
.boite {
  width: min(560px, 100%); max-height: 84vh; overflow: auto;
  background: var(--surface); color: var(--texte);
  border: 1px solid var(--bord); border-radius: var(--rayon-grand);
  box-shadow: var(--ombre); padding: 1.1rem 1.25rem;
}
.boite.large { width: min(760px, 100%); }
header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 0.75rem; }
h2 { margin: 0; }
.fermer {
  width: var(--tactile); height: var(--tactile); border: 0; border-radius: var(--rayon);
  background: transparent; cursor: pointer; display: grid; place-items: center;
}
.fermer:hover { background: var(--surface-2); }
footer { display: flex; justify-content: flex-end; gap: 0.6rem; margin-top: 1rem; }
</style>
