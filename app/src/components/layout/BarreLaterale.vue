<script setup lang="ts">
// Menu de gauche, construit depuis router.ts (seulement les pages autorisées au rôle).
import { computed } from 'vue'
import { t } from '../../i18n'
import { peutVoir } from '../../roles'
import { routes } from '../../router'
import { role } from '../../session'

defineProps<{ ouvert: boolean }>()
const emit = defineEmits<{ fermer: [] }>()

const entrees = computed(() =>
  routes.filter((r) => r.meta?.menu && peutVoir(role.value, r.meta.roles)),
)
</script>

<template>
  <nav class="barre" :class="{ ouvert }" :aria-label="t('app.nom')">
    <div class="marque">{{ t('app.nom') }}</div>
    <RouterLink v-for="r in entrees" :key="String(r.name)" :to="r.path" class="lien" @click="emit('fermer')">
      <component :is="r.meta!.icone" :size="22" aria-hidden="true" />
      <span>{{ t(r.meta!.titre!) }}</span>
    </RouterLink>
  </nav>
  <div v-if="ouvert" class="voile" @click="emit('fermer')"></div>
</template>

<style scoped>
.barre {
  width: 250px; flex: none; display: flex; flex-direction: column; gap: 0.2rem;
  padding: 1rem 0.75rem; background: var(--surface); border-right: 1px solid var(--bord);
  height: 100vh; position: sticky; top: 0; overflow-y: auto;
}
.marque { font-weight: 700; font-size: 1.15rem; padding: 0.4rem 0.75rem 1rem; }
.lien {
  display: flex; align-items: center; gap: 0.75rem; min-height: 48px; padding: 0.5rem 0.75rem;
  border-radius: var(--rayon); color: var(--texte); text-decoration: none; font-weight: 500;
}
.lien:hover { background: var(--surface-2); }
.lien.router-link-exact-active,
.lien.router-link-active:not([href='/']) { background: var(--accent-doux); color: var(--accent); font-weight: 650; }
.voile { display: none; }
/* Tablette / téléphone : le menu devient un tiroir */
@media (max-width: 900px) {
  .barre {
    position: fixed; z-index: 40; left: 0; top: 0; transform: translateX(-100%);
    transition: transform 0.2s; box-shadow: var(--ombre);
  }
  .barre.ouvert { transform: translateX(0); }
  .voile { display: block; position: fixed; inset: 0; z-index: 39; background: rgba(0, 0, 0, 0.4); }
}
</style>
