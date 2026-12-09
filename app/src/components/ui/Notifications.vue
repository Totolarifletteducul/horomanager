<script setup lang="ts">
import { X } from '@lucide/vue'
import { fermerNotification, notifications } from '../../composables/notifications'
import { t } from '../../i18n'
</script>

<template>
  <div class="pile" aria-live="polite">
    <div v-for="n in notifications" :key="n.id" class="notif" :class="n.type" role="status">
      <div>
        <strong>{{ n.titre }}</strong>
        <p v-if="n.texte">{{ n.texte }}</p>
      </div>
      <button :aria-label="t('commun.fermer')" @click="fermerNotification(n.id)"><X :size="20" /></button>
    </div>
  </div>
</template>

<style scoped>
.pile {
  position: fixed; right: 1rem; bottom: 1rem; z-index: 60;
  display: flex; flex-direction: column; gap: 0.6rem; width: min(420px, calc(100% - 2rem));
}
.notif {
  display: flex; justify-content: space-between; gap: 0.75rem; align-items: flex-start;
  background: var(--surface); border: 1px solid var(--bord); border-left: 6px solid var(--accent);
  border-radius: var(--rayon); box-shadow: var(--ombre); padding: 0.75rem 0.9rem;
}
.notif.succes { border-left-color: var(--succes); }
.notif.erreur { border-left-color: var(--danger); }
p { margin: 0.2rem 0 0; color: var(--texte-doux); }
button {
  flex: none; width: 36px; height: 36px; border: 0; background: transparent;
  border-radius: var(--rayon); cursor: pointer; display: grid; place-items: center;
}
button:hover { background: var(--surface-2); }
</style>
