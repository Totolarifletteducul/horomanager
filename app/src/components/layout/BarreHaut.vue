<script setup lang="ts">
import { LogOut, Menu, Moon, Search, Sun } from '@lucide/vue'
import { useRouter } from 'vue-router'
import { basculerTheme, theme } from '../../composables/theme'
import { t } from '../../i18n'
import { fermerSession, session } from '../../session'
import IndicateurSynchro from './IndicateurSynchro.vue'

const emit = defineEmits<{ menu: []; rechercher: [] }>()
const router = useRouter()

async function deconnexion() {
  if (await fermerSession()) router.push({ name: 'connexion' })
}
</script>

<template>
  <header class="barre">
    <button class="icone menu" :aria-label="t('menu.ouvrirMenu')" @click="emit('menu')"><Menu :size="24" /></button>
    <button class="recherche" @click="emit('rechercher')">
      <Search :size="20" aria-hidden="true" />
      <span class="libelle">{{ t('recherche.placeholder') }}</span>
      <kbd>{{ t('recherche.raccourci') }}</kbd>
    </button>
    <div class="droite">
      <IndicateurSynchro />
      <button class="icone" :aria-label="theme === 'sombre' ? t('theme.clair') : t('theme.sombre')" :title="theme === 'sombre' ? t('theme.clair') : t('theme.sombre')" @click="basculerTheme">
        <Sun v-if="theme === 'sombre'" :size="22" /><Moon v-else :size="22" />
      </button>
      <div v-if="session" class="qui">
        <strong>{{ session.utilisateur.nom_affiche }}</strong>
        <span>{{ session.atelier.nom }} · {{ t(`roles.${session.utilisateur.role}`) }}</span>
      </div>
      <button class="icone" :aria-label="t('connexion.seDeconnecter')" :title="t('connexion.seDeconnecter')" @click="deconnexion"><LogOut :size="22" /></button>
    </div>
  </header>
</template>

<style scoped>
.barre {
  display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 1.25rem;
  background: var(--surface); border-bottom: 1px solid var(--bord); position: sticky; top: 0; z-index: 30;
}
.icone {
  width: var(--tactile); height: var(--tactile); flex: none; display: grid; place-items: center;
  border: 0; border-radius: var(--rayon); background: transparent; cursor: pointer;
}
.icone:hover { background: var(--surface-2); }
.menu { display: none; }
.recherche {
  flex: 1; max-width: 520px; display: flex; align-items: center; gap: 0.6rem; min-height: var(--tactile);
  padding: 0.4rem 0.8rem; border: 1px solid var(--bord); border-radius: var(--rayon);
  background: var(--fond); color: var(--texte-doux); cursor: pointer; text-align: left;
}
.libelle { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
kbd { font-family: inherit; font-size: 0.85rem; border: 1px solid var(--bord); border-radius: 5px; padding: 0 0.4rem; }
.droite { margin-left: auto; display: flex; align-items: center; gap: 0.5rem; }
.qui { display: flex; flex-direction: column; line-height: 1.25; text-align: right; }
.qui span { color: var(--texte-doux); font-size: 0.9rem; }
@media (max-width: 900px) {
  .menu { display: grid; }
  .qui, kbd { display: none; }
  .barre { padding: 0.5rem 0.75rem; }
}
@media (max-width: 600px) { .libelle { display: none; } .recherche { flex: none; } }
</style>
